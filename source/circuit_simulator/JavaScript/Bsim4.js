/*
	circuit_simulator: a transistor inside a chip, by BSIM4 (roadmap step 9.9): its equations are in Bsim4Model.js, the numbers of
	a real process in Sky130.js, and this is the device that the engine solves with. Its element: { kind: "bsim4", nodes: [drain,
	gate, source, bulk], device, corner, w, l, nf, m, ad, as, pd, ps, nrd, nrs, delvto }. device: which of the process's
	transistors it is, and corner how its chip came out, by the names that Sky130.js has; w and l: the drawn channel in m, w that
	of all nf fingers together; m: how many alike are side by side; ad and as, pd and ps: the areas in m² and the perimeters in m
	of the drain and the source; nrd and nrs: how many squares the current crosses in each; delvto: V added to the threshold that
	the size and the corner give. What is left out is 0, but nf and m, which are 1, and corner, which is typical. In place of device
	and corner it may have a card of its own, as Bsim4Model.js takes one: a netlist's .model (Spice.js).

	Inside it has up to five nodes more, as ngspice-47's bsim4v5 with RDSMOD 0 and RBODYMOD 1: the channel's drain and source,
	behind the resistance of their diffusions, and three in the bulk, one under the channel and one beside each junction. Five
	resistances join these three and the bulk's own node. The equation of an end takes those of the nodes inside it (add_node in
	Engine.js): what leaks through a transistor that is off would be lost in the last digit of the two voltages at 30 Ω.

	All currents here leave a node into the transistor. A PMOS is an NMOS with its voltages and currents negated. Limiting and
	the test of convergence are b4v5ld.c's: DEVfetlim and DEVlimvds for the gate and the drain, DEVpnjlim for the junctions; as
	with Mosfet (Devices.js), a voltage that limiting held back has not converged. The charges are BSIM4's own, which add up to
	zero at every voltage, so charge is conserved.

	A chip has many of them, so they are stored in columns and worked out in one loop (Bank.js, roadmap step 9.8). With the option
	bypass one that hardly moved since it was last worked out goes by its tangent there, as b4v5ld.c's does with BYPASS.
*/
class Bsim4 {
	/////////////////////////// Static

	/////////// Variables

	/*
		What the last load computed of each: the limited voltages from the inner source, the threshold, the steady currents that enter
		by the inner drain (id) and by the bulk under the channel (ib) with their slopes by VGS, VDS and VBS, those of the two
		junctions with theirs, and what the panel shows. sign: 1, or -1 for a PMOS; many: how many alike are side by side.
		drain, gate, source, bulk, beside_drain and beside_source: its nodes, the inner ones (Engine.place_of). state: the first of its
		charges: the gate's, the inner drain's with its junction's, that of the bulk under the channel, the drain junction's and the
		source junction's. term: the first of its terms but for the resistances', in the order of setup.
	*/
	static columns = {
		numbers: ["vgs", "vds", "vbs", "vdbs", "vsbs", "threshold", "id", "id_g", "id_d", "id_b", "ib", "ib_g", "ib_d", "ib_b", "ibd", "gbd", "ibs", "gbs", "overdrive", "saturation", "gm", "gds", "gmbs", "sign", "many"],
		wholes: ["drain", "gate", "source", "bulk", "beside_drain", "beside_source", "state", "term"]
	};

	// What b4v5ld.c limits the junctions with: V_T at 27 °C, and the voltage from which on it does, as for a junction of 1e-14 A.
	static #thermal = Physics.thermal_voltage(Physics.spice_temperature);
	static #critical = this.#thermal * Math.log(this.#thermal / (Math.SQRT2 * 1e-14));

	// The numbers of each device, corner, size and temperature so far: a chip has thousands of transistors and a few sizes. Past most of them they are forgotten, as where each run draws its own thresholds. A card of its own counts by its number.
	static #prepared = new Map();
	static #most = 4096;
	static #numbers = new WeakMap();
	static #cards = 0;

	// Where the functions of Bsim4Model.js put what they find: the channel, and what is read at once.
	static #out = Bsim4Model.blank();
	static #side = { gate: 0, gate_g: 0, leak: 0, leak_g: 0, leak_d: 0, leak_b: 0, current: 0, conductance: 0, charge: 0, capacitance: 0 };

	/*
		What the voltages make of one transistor (#work_out), or its tangent (#go_on): five times four numbers, a value and its slopes by VGS, VDS and VBS: the steady currents by the inner drain and by the bulk under the channel, then the charges of
		the gate, the inner drain without its junction's, and the bulk; and for the drain's junction and the source's its current and slope, and after both their charges and capacitances.
	*/
	static #now = new Float64Array(28);
	// How many numbers each keeps of its last full evaluation, for the option bypass: the five voltages, and those of #now.
	static #kept = 33;
	static #none = [];


	/////////// APIs

	// A transistor's numbers (Bsim4Model.prepare) at a temperature in kelvin: the same object for all that are alike.
	static prepared(element, kelvin) {
		const { card = null, device, corner = Sky130.typical, w, l, nf = 1, ad = 0, as = 0, pd = 0, ps = 0, nrd = 0, nrs = 0, delvto = 0 } = element;
		if (card !== null && !this.#numbers.has(card)) this.#numbers.set(card, ++this.#cards);
		const key = [card !== null ? this.#numbers.get(card) : device, corner, w, l, nf, ad, as, pd, ps, nrd, nrs, delvto, kelvin].join(' ');
		let found = this.#prepared.get(key);
		if (found === undefined) {
			const [sheet, shift] = card !== null ? [card.rsh, 0] : [Sky130.sheet(device, w, nf), Sky130.shift(device, corner, w, l)];
			found = Bsim4Model.prepare(card !== null ? card : Sky130.card(device, corner, Sky130.bin(device, w / nf, l)), { w: w, l: l, nf: nf, ad: ad, as: as, pd: pd, ps: ps, nrd: nrd, nrs: nrs, rsh: sheet, delvto: delvto + shift }, kelvin);
			if (this.#prepared.size >= this.#most) this.#prepared.clear();
			this.#prepared.set(key, found);
		}
		return found;
	}

	// Sets the limiting memory of each to the voltages of the engine's present solution.
	static sync(engine, bank, list, count) {
		const { potentials } = engine;
		const { vgs, vds, vbs, vdbs, vsbs, sign } = bank.numbers;
		const { drain, gate, source, bulk, beside_drain, beside_source } = bank.wholes;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const low = potentials[source[place]];
			vgs[place] = sign[place] * (potentials[gate[place]] - low);
			vds[place] = sign[place] * (potentials[drain[place]] - low);
			vbs[place] = sign[place] * (potentials[bulk[place]] - low);
			vdbs[place] = sign[place] * (potentials[beside_drain[place]] - low);
			vsbs[place] = sign[place] * (potentials[beside_source[place]] - low);
		}
	}

	/*
		Which of these is past the end of its model, in words, or null: the one that ends first. In BSIM4 the top speed of the carriers falls as it gets warmer, VSAT - AT (T / TNOM - 1), and once it is 0 there are no equations left (Bsim4Model.prepare).
	*/
	static ended(bank) {
		let first = -1;
		for (let place = 0; place < bank.count; place++) {
			const { vsat, ends } = bank.cards[place];
			if (!(vsat > 0) && (first < 0 || ends < bank.cards[first].ends)) first = place;
		}
		if (first < 0) return null;
		const { kelvin, ends } = bank.cards[first];
		return bank.devices[first].id + "'s model ends at " + Units.format(Physics.celsius(ends), "celsius") + ", and it is at " + Units.format(Physics.celsius(kelvin), "celsius") + ": the top speed of its carriers there, VSAT - AT (T / TNOM - 1) in BSIM4, is 0 or less.";
	}

	/*
		Whether one of these is why a run finds no way on, at the voltages that they were given (sync): { device, words }, or null. It is the one whose body has the most negative capacitance. BSIM4's charge of a body falls while its voltage rises
		where the body, under the channel, is some tenths of a volt above the source or the drain of a channel that conducts (for a PMOS below), and with a gate past the voltages that SkyWater states already below them. The equations of such a node
		can end at a voltage: before it there are two solutions, past it none. The resistances of a body let a steep edge lift the middle of a large transistor there while its outer end is on ground.
	*/
	static strained(engine, bank) {
		const { vgs, vds, vbs, vdbs, vsbs, many, sign } = bank.numbers;
		let least = 0;
		let worst = -1;
		for (let place = 0; place < bank.count; place++) {
			Bsim4.#work_out(bank.cards[place], vgs[place], vds[place], vbs[place], vdbs[place], vsbs[place], engine.options.gmin);
			const capacitance = Bsim4.#now[19] * many[place];
			if (capacitance >= least) continue;
			least = capacitance;
			worst = place;
		}
		if (worst < 0) return null;
		const device = bank.devices[worst];
		const low = Math.min(vds[worst], 0);
		const [gate, body] = [Units.format(vgs[worst] - low, "volt", 3), Units.format(vbs[worst] - low, "volt", 3)];
		const words = "Under the channel of " + device.id + " its body is " + body + (sign[worst] < 0 ? " below its " : " above its ") + (low < 0 ? "drain" : "source") + ", and its gate " + gate + ": there BSIM4 has the body's charge fall while its voltage rises, and its equations have no way on. Slower edges or a smaller transistor can help.";
		return { device: device, words: words };
	}

	static evaluate(engine, bank, list, count) {
		const { potentials, state0, terms, notes, initial_junction, predicting, prediction } = engine;
		const { gmin, reltol, abstol } = engine.options;
		const tangents = engine.bypasses ? bank.tangents(Bsim4.#kept) : null;
		let followed = 0;
		const { devices, cards } = bank;
		const { vgs: at_vgs, vds: at_vds, vbs: at_vbs, vdbs: at_vdbs, vsbs: at_vsbs, threshold: at_threshold, overdrive, saturation, gm, gds, gmbs, sign: signs, many: manies } = bank.numbers;
		const { id: at_id, id_g: at_id_g, id_d: at_id_d, id_b: at_id_b, ib: at_ib, ib_g: at_ib_g, ib_d: at_ib_d, ib_b: at_ib_b, ibd: at_ibd, gbd: at_gbd, ibs: at_ibs, gbs: at_gbs } = bank.numbers;
		const { drain, gate, source, bulk, beside_drain, beside_source, state, term } = bank.wholes;
		const moving = engine.mode !== "dc";
		const thermal = Bsim4.#thermal;
		const critical = Bsim4.#critical;
		const now = Bsim4.#now;
		const out = Bsim4.#out;
		for (let index = 0; index < count; index++) {
			const place = list[index];
			const card = cards[place];
			const sign = signs[place];
			const many = manies[place];
			const swept = predicting ? devices[place].#swept : Bsim4.#none;
			const last = swept.length ? swept[0] : null;
			const before_vgs = last === null ? at_vgs[place] : last[0];
			const before_vds = last === null ? at_vds[place] : last[1];
			const before_vbs = last === null ? at_vbs[place] : last[2];
			const before_vdbs = last === null ? at_vdbs[place] : last[3];
			const before_vsbs = last === null ? at_vsbs[place] : last[4];

			// The voltages from the inner source: at an operating point's first iteration those that b4v5ld.c starts at, else the solution's, limited.
			let vgs = card.vth0 + 0.1;
			let vds = 0.1;
			let vbs = 0;
			let vdbs = 0;
			let vsbs = 0;
			let asked = null;
			if (!initial_junction) {
				const low = potentials[source[place]];
				vgs = sign * (potentials[gate[place]] - low);
				vds = sign * (potentials[drain[place]] - low);
				vbs = sign * (potentials[bulk[place]] - low);
				vdbs = sign * (potentials[beside_drain[place]] - low);
				vsbs = sign * (potentials[beside_source[place]] - low);
				if (last !== null) {
					const older = swept[1] || last;
					vgs = last[0] + prediction * (last[0] - older[0]);
					vds = last[1] + prediction * (last[1] - older[1]);
					vbs = last[2] + prediction * (last[2] - older[2]);
					vdbs = last[3] + prediction * (last[3] - older[3]);
					vsbs = last[4] + prediction * (last[4] - older[4]);
				}
				if (notes !== null) asked = { vgs: vgs, vds: vds, vbs: vbs };
				const asked_vgs = vgs;
				const asked_vds = vds;
				const threshold = at_threshold[place];
				const vgd = vgs - vds;
				if (before_vds >= 0) {
					vgs = Mosfet.limit_gate(vgs, before_vgs, threshold);
					vds = Mosfet.limit_drain(vgs - vgd, before_vds);
				}
				else {
					const held = Mosfet.limit_gate(vgd, before_vgs - before_vds, threshold);
					vds = -Mosfet.limit_drain(held - vgs, -before_vds);
					vgs = held + vds;
				}
				// Rounding in vgs - vgd is no limiting.
				if (Math.abs(vgs - asked_vgs) + Math.abs(vds - asked_vds) > 1e-12 * (1 + Math.abs(vgs) + Math.abs(vds))) engine.limited = true;
				// The bulk's, from the end that is the source now. That under the channel has no junction, so it does not hold the solution up.
				const from = vds >= 0 ? 0 : vds;
				const before_from = vds >= 0 ? 0 : before_vds;
				if (Diode.limits(vbs - from, before_vbs - before_from, thermal, critical)) vbs = Diode.limit(vbs - from, before_vbs - before_from, thermal, critical) + from;
				if (Diode.limits(vdbs - from, before_vdbs - before_from, thermal, critical)) {
					vdbs = Diode.limit(vdbs - from, before_vdbs - before_from, thermal, critical) + from;
					engine.limited = true;
				}
				if (Diode.limits(vsbs - from, before_vsbs - before_from, thermal, critical)) {
					vsbs = Diode.limit(vsbs - from, before_vsbs - before_from, thermal, critical) + from;
					engine.limited = true;
				}
			}

			// What the voltages make of it, or its tangent.
			const own = Bsim4.#kept * place;
			if (tangents !== null && Bsim4.#serves(tangents, own, vgs, vds, vbs, vdbs, vsbs, engine.options)) {
				followed++;
				Bsim4.#go_on(tangents, own, vgs, vds, vbs, vdbs, vsbs);
			}
			else {
				Bsim4.#work_out(card, vgs, vds, vbs, vdbs, vsbs, gmin);
				at_threshold[place] = out.vth;
				overdrive[place] = out.vgst;
				saturation[place] = out.vdsat;
				gm[place] = out.gm;
				gds[place] = out.gds;
				gmbs[place] = out.gmbs;
				if (tangents !== null) Bsim4.#keep(tangents, own, vgs, vds, vbs, vdbs, vsbs);
			}
			const id = now[0];
			const id_g = now[1];
			const id_d = now[2];
			const id_b = now[3];
			const ib = now[4];
			const ib_g = now[5];
			const ib_d = now[6];
			const ib_b = now[7];
			const ibd = now[20];
			const gbd = now[21];
			const ibs = now[22];
			const gbs = now[23];

			// Convergence, as b4v5ld.c: the drain's and the bulk's currents here against what the last solve took them for.
			const vdbd = vdbs - vds;
			const moved_g = vgs - before_vgs;
			const moved_d = vds - before_vds;
			const moved_b = vbs - before_vbs;
			const guess_ibd = at_ibd[place] + at_gbd[place] * (vdbd - before_vdbs + before_vds);
			const guess_ibs = at_ibs[place] + at_gbs[place] * (vsbs - before_vsbs);
			const guess_drain = at_id[place] + at_id_g[place] * moved_g + at_id_d[place] * moved_d + at_id_b[place] * moved_b - guess_ibd;
			const guess_bulk = at_ib[place] + at_ib_g[place] * moved_g + at_ib_d[place] * moved_d + at_ib_b[place] * moved_b + guess_ibd + guess_ibs;
			if (!Bank.near(guess_drain, id - ibd, reltol, abstol) || !Bank.near(guess_bulk, ib + ibd + ibs, reltol, abstol)) engine.unconverged = true;
			at_vgs[place] = vgs;
			at_vds[place] = vds;
			at_vbs[place] = vbs;
			at_vdbs[place] = vdbs;
			at_vsbs[place] = vsbs;
			at_id[place] = id;
			at_id_g[place] = id_g;
			at_id_d[place] = id_d;
			at_id_b[place] = id_b;
			at_ib[place] = ib;
			at_ib_g[place] = ib_g;
			at_ib_d[place] = ib_d;
			at_ib_b[place] = ib_b;
			at_ibd[place] = ibd;
			at_gbd[place] = gbd;
			at_ibs[place] = ibs;
			at_gbs[place] = gbs;

			// The charges, and as currents once time passes.
			const slot = state[place];
			state0[slot] = now[8] * many;
			state0[slot + 2] = (now[12] - now[24]) * many;
			state0[slot + 4] = now[16] * many;
			state0[slot + 6] = now[24] * many;
			state0[slot + 8] = now[26] * many;
			let rate = 0;
			let into_gate = 0;
			let into_drain = 0;
			let into_bulk = 0;
			let across_drain = 0;
			let across_source = 0;
			if (moving) {
				rate = engine.integrate(slot, 1, (Math.abs(now[9]) + Math.abs(now[10]) + Math.abs(now[11])) * many);
				engine.integrate(slot + 2, 1, (Math.abs(now[13]) + Math.abs(now[14]) + Math.abs(now[15]) + now[25]) * many);
				engine.integrate(slot + 4, 1, (Math.abs(now[17]) + Math.abs(now[18]) + Math.abs(now[19])) * many);
				engine.integrate(slot + 6, 1, now[25] * many);
				engine.integrate(slot + 8, 1, now[27] * many);
				into_gate = state0[slot + 1];
				across_drain = state0[slot + 7];
				into_drain = state0[slot + 3] + across_drain;
				into_bulk = state0[slot + 5];
				across_source = state0[slot + 9];
			}

			// All of it into the equations. At an operating point nothing enters by the gate.
			const first = term[place];
			const at_drain = (gbd + rate * now[25]) * many;
			const at_source = (gbs + rate * now[27]) * many;
			terms[first] = at_drain;
			terms[first + 1] = at_source;
			terms[first + 2] = sign * (ibd * many + across_drain - at_drain * vdbd);
			terms[first + 3] = sign * (ibs * many + across_source - at_source * vsbs);
			Bsim4.#spread(terms, first + 4, sign, id * many + into_drain, (id_g + rate * now[13]) * many, (id_d + rate * now[14]) * many, (id_b + rate * now[15]) * many, vgs, vds, vbs);
			Bsim4.#spread(terms, first + 9, sign, ib * many + into_bulk, (ib_g + rate * now[17]) * many, (ib_d + rate * now[18]) * many, (ib_b + rate * now[19]) * many, vgs, vds, vbs);
			Bsim4.#spread(terms, first + 14, sign, into_gate, rate * now[9] * many, rate * now[10] * many, rate * now[11] * many, vgs, vds, vbs);
			if (notes === null) continue;
			const forward = vds >= 0;
			notes.tell({
				state: Bsim4.#region(vds, out.vgst, out.vdsat), type: sign < 0 ? "PMOS" : "NMOS", asked: asked, vgs: vgs, vds: vds, vbs: vbs, reversed: !forward, gate: forward ? vgs : vgs - vds, across: forward ? vds : -vds, bulk: forward ? vbs : vbs - vds,
				threshold: out.vth, overdrive: out.vgst, ideality: out.n, thermal: card.vt, driven: out.vgst_eff, saturation: out.vdsat, counted: out.vds_eff, fastest: out.esat_l, thinning: out.a_bulk, beta: out.beta * many, conductance: out.g_ch * many, rest: out.rest,
				channel: out.current * many, gm: out.gm * many, gds: out.gds * many, gmbs: out.gmbs * many
			}, moving ? [] : [first + 14, first + 15, first + 16, first + 17, first + 18]);
		}
		engine.stats.evaluations += count;
		engine.stats.tangents += followed;
	}


	/////////// Helpers

	/*
		What the voltages from the inner source make of a transistor of these numbers, into #now, and of its channel, into #out. The channel's drain and source are taken by the sign of VDS. Its slopes there are by the voltages from its source: turned
		round, by VGD, -VDS and VBD.
	*/
	static #work_out(card, vgs, vds, vbs, vdbs, vsbs, gmin) {
		const now = Bsim4.#now;
		const out = Bsim4.#out;
		const side = Bsim4.#side;
		const forward = vds >= 0;
		const across = forward ? vds : -vds;
		Bsim4Model.poly_gate(card, forward ? vgs : vgs - vds, out);
		Bsim4Model.channel(card, out.gate, out.gate_g, across, forward ? vbs : vbs - vds, out);
		let id = forward ? out.current + out.ionized : -out.current;
		let id_g = forward ? out.gm + out.ionized_g : -out.gm;
		let id_d = forward ? out.gds + out.ionized_d : out.gm + out.gds + out.gmbs;
		let id_b = forward ? out.gmbs + out.ionized_b : -out.gmbs;
		let ib = -out.ionized;
		let ib_g = -out.ionized_g;
		let ib_d = forward ? -out.ionized_d : out.ionized_g + out.ionized_d + out.ionized_b;
		let ib_b = -out.ionized_b;

		// What leaks into the bulk where the gate's field bends the bands: from the drain, and from the source.
		if (card.agidl > 0) {
			Bsim4Model.poly_gate(card, vgs, side);
			Bsim4Model.leak(card, vds - side.gate, side.gate_g, vbs - vds, side);
			id += side.leak;
			id_g += side.leak_g;
			id_d += side.leak_d;
			id_b += side.leak_b;
			ib -= side.leak;
			ib_g -= side.leak_g;
			ib_d -= side.leak_d;
			ib_b -= side.leak_b;
			Bsim4Model.poly_gate(card, vgs - vds, side);
			Bsim4Model.leak(card, -vds - side.gate, side.gate_g, vbs, side);
			ib -= side.leak;
			ib_g -= side.leak_g;
			ib_d += side.leak_g + side.leak_d + side.leak_b;
			ib_b -= side.leak_b;
		}
		now[0] = id;
		now[1] = id_g;
		now[2] = id_d;
		now[3] = id_b;
		now[4] = ib;
		now[5] = ib_g;
		now[6] = ib_d;
		now[7] = ib_b;

		// The two junctions, with GMIN.
		const vdbd = vdbs - vds;
		Bsim4Model.junction_current(card.drain, vdbd, gmin, side);
		now[20] = side.current;
		now[21] = side.conductance;
		Bsim4Model.junction_current(card.source, vsbs, gmin, side);
		now[22] = side.current;
		now[23] = side.conductance;
		Bsim4Model.junction_charge(card.drain, vdbd, side);
		now[24] = side.charge;
		now[25] = side.capacitance;
		Bsim4Model.junction_charge(card.source, vsbs, side);
		now[26] = side.charge;
		now[27] = side.capacitance;

		// The charges: the channel's and the bulk's, and those of the gate over the drain, the source and the field oxide.
		Bsim4Model.charges(card, across, out);
		let qg = out.qg;
		let qg_g = out.qg_g;
		let qg_d = out.qg_d;
		let qg_b = out.qg_b;
		let qd = out.qd;
		let qd_g = out.qd_g;
		let qd_d = out.qd_d;
		let qd_b = out.qd_b;
		let qb = out.qb;
		let qb_g = out.qb_g;
		let qb_d = out.qb_d;
		let qb_b = out.qb_b;
		if (!forward) {
			// The end that the model calls the source is the drain here, and slopes are by VGS, VDS and VBS again.
			const by_source = -(out.qg_d + out.qb_d + out.qd_d);
			qd = -(out.qg + out.qb + out.qd);
			qd_g = -(out.qg_g + out.qb_g + out.qd_g);
			qd_b = -(out.qg_b + out.qb_b + out.qd_b);
			qd_d = -(qd_g + by_source + qd_b);
			qg_d = -(out.qg_g + out.qg_d + out.qg_b);
			qb_d = -(out.qb_g + out.qb_d + out.qb_b);
		}
		Bsim4Model.overlap(card, vgs - vds, card.cgdo, card.cgdl, side);
		qg += side.charge;
		qg_g += side.capacitance;
		qg_d -= side.capacitance;
		qd -= side.charge;
		qd_g -= side.capacitance;
		qd_d += side.capacitance;
		Bsim4Model.overlap(card, vgs, card.cgso, card.cgsl, side);
		qg += side.charge;
		qg_g += side.capacitance;
		qg += card.cgbo * (vgs - vbs);
		qg_g += card.cgbo;
		qg_b -= card.cgbo;
		qb -= card.cgbo * (vgs - vbs);
		qb_g -= card.cgbo;
		qb_b += card.cgbo;
		now[8] = qg;
		now[9] = qg_g;
		now[10] = qg_d;
		now[11] = qg_b;
		now[12] = qd;
		now[13] = qd_g;
		now[14] = qd_d;
		now[15] = qd_b;
		now[16] = qb;
		now[17] = qb_g;
		now[18] = qb_d;
		now[19] = qb_b;
	}

	// A current out of an inner node into the inner source, signed for an NMOS, and its slopes by VGS, VDS and VBS, as the four flows and the current that setup has for it.
	static #spread(terms, first, sign, current, by_gate, by_drain, by_bulk, vgs, vds, vbs) {
		terms[first] = by_gate;
		terms[first + 1] = by_drain;
		terms[first + 2] = by_bulk;
		terms[first + 3] = -(by_gate + by_drain + by_bulk);
		terms[first + 4] = sign * (current - by_gate * vgs - by_drain * vds - by_bulk * vbs);
	}

	// The option bypass: what each keeps of its last full evaluation.
	static #keep(tangents, own, vgs, vds, vbs, vdbs, vsbs) {
		const now = Bsim4.#now;
		tangents[own] = vgs;
		tangents[own + 1] = vds;
		tangents[own + 2] = vbs;
		tangents[own + 3] = vdbs;
		tangents[own + 4] = vsbs;
		for (let index = 0; index < now.length; index++) tangents[own + 5 + index] = now[index];
	}

	// Whether the voltages are so near to those where the transistor was last worked out, and by the slopes there its currents too, that the tangent serves (b4v5ld.c).
	static #serves(tangents, own, vgs, vds, vbs, vdbs, vsbs, { reltol, abstol, vntol }) {
		const [at_vgs, at_vds, at_vbs, at_vdbs, at_vsbs] = [tangents[own], tangents[own + 1], tangents[own + 2], tangents[own + 3], tangents[own + 4]];
		if (!Bank.near(vgs, at_vgs, reltol, vntol) || !Bank.near(vds, at_vds, reltol, vntol) || !Bank.near(vbs, at_vbs, reltol, vntol) || !Bank.near(vdbs, at_vdbs, reltol, vntol) || !Bank.near(vsbs, at_vsbs, reltol, vntol)) return false;
		if (!Bank.near(vbs - vds, at_vbs - at_vds, reltol, vntol) || !Bank.near(vdbs - vds, at_vdbs - at_vds, reltol, vntol)) return false;
		const from = own + 5;
		const moved_g = vgs - at_vgs;
		const moved_d = vds - at_vds;
		const moved_b = vbs - at_vbs;
		const drain = tangents[from] - tangents[from + 20];
		const by_drain = tangents[from + 1] * moved_g + tangents[from + 2] * moved_d + tangents[from + 3] * moved_b - tangents[from + 21] * (vdbs - at_vdbs - moved_d);
		if (!Bank.near(drain + by_drain, drain, reltol, abstol)) return false;
		const bulk = tangents[from + 4] + tangents[from + 20] + tangents[from + 22];
		const by_bulk = tangents[from + 5] * moved_g + tangents[from + 6] * moved_d + tangents[from + 7] * moved_b + tangents[from + 21] * (vdbs - at_vdbs - moved_d) + tangents[from + 23] * (vsbs - at_vsbs);
		return Bank.near(bulk + by_bulk, bulk, reltol, abstol);
	}

	// The option bypass: #now by the slopes that the transistor kept, from the voltages where it was last worked out.
	static #go_on(tangents, own, vgs, vds, vbs, vdbs, vsbs) {
		const now = Bsim4.#now;
		const from = own + 5;
		for (let index = 0; index < now.length; index++) now[index] = tangents[from + index];
		const moved_g = vgs - tangents[own];
		const moved_d = vds - tangents[own + 1];
		const moved_b = vbs - tangents[own + 2];
		for (let index = 0; index < 20; index += 4) now[index] += now[index + 1] * moved_g + now[index + 2] * moved_d + now[index + 3] * moved_b;
		const moved_drain = vdbs - tangents[own + 3] - moved_d;
		const moved_source = vsbs - tangents[own + 4];
		now[20] += now[21] * moved_drain;
		now[22] += now[23] * moved_source;
		now[24] += now[25] * moved_drain;
		now[26] += now[27] * moved_source;
	}

	// Where the channel works: below its threshold, which is not off, or past it, up to VDSAT as a resistance and from there on saturated.
	static #region(vds, overdrive, saturation) {
		if (overdrive <= 0) return "below";
		return Math.abs(vds) < saturation ? "linear" : "saturated";
	}


	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;
	element = null;
	bank = null;
	place = 0;
	// How long the step was, in seconds, with which the run last went over a moment because of it (strained); 0 while none has.
	gone_over = 0;

	#own = null;
	#kelvin = Physics.spice_temperature;
	// The inner nodes: the channel's drain and source (the outer ones where nothing is between), the bulk under it, and the bulk beside each junction.
	#drain = 0;
	#source = 0;
	#bulk = 0;
	#beside_drain = 0;
	#beside_source = 0;
	// The resistances, { from, to, term } each: the bulk's five, then those of the drain and the source that have one.
	#resistances = [];
	// The first of its charges (columns).
	#state = 0;
	#swept = [];


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.element = element;
		this.#own = typeof element.temperature === "number" ? element.temperature : null;
	}

	setup(engine) {
		const [drain, gate, source, bulk] = this.nodes;
		this.bank = engine.bank(Bsim4);
		this.place = this.bank.add(this);
		this.temperature_update(engine);
		const { drain_conductance, source_conductance } = this.bank.cards[this.place];
		this.#drain = drain_conductance !== null ? engine.add_node("inner drain", drain) : drain;
		this.#source = source_conductance !== null ? engine.add_node("inner source", source) : source;
		this.#bulk = engine.add_node("bulk under the channel", bulk);
		this.#beside_drain = engine.add_node("bulk beside the drain", bulk);
		this.#beside_source = engine.add_node("bulk beside the source", bulk);
		const { numbers, wholes } = this.bank;
		numbers.sign[this.place] = (this.element.card ? this.element.card.type : Sky130.channel(this.element.device)) === "PMOS" ? -1 : 1;
		for (const [name, node] of [["drain", this.#drain], ["gate", gate], ["source", this.#source], ["bulk", this.#bulk], ["beside_drain", this.#beside_drain], ["beside_source", this.#beside_source]]) wholes[name][this.place] = engine.place_of(node);
		const pairs = [[this.#bulk, bulk], [this.#bulk, this.#beside_drain], [this.#bulk, this.#beside_source], [bulk, this.#beside_drain], [bulk, this.#beside_source]];
		if (drain_conductance !== null) pairs.push([drain, this.#drain]);
		if (source_conductance !== null) pairs.push([source, this.#source]);
		this.#resistances = [];
		for (const [from, to] of pairs) this.#resistances.push({ from: from, to: to, term: engine.add_inner_conductance(from, to) });
		wholes.term[this.place] = engine.add_conductance(this.#beside_drain, this.#drain);
		engine.add_conductance(this.#beside_source, this.#source);
		engine.add_current(this.#beside_drain, this.#drain);
		engine.add_current(this.#beside_source, this.#source);
		for (const from of [this.#drain, this.#bulk, gate]) {
			// As #spread writes them.
			for (const node of [gate, this.#drain, this.#bulk, this.#source]) engine.add_flow(from, this.#source, node);
			engine.add_current(from, this.#source);
		}
		const [d, g, s, b] = [engine.row(this.#drain), engine.row(gate), engine.row(this.#source), engine.row(this.#bulk)];
		const [db, sb] = [engine.row(this.#beside_drain), engine.row(this.#beside_source)];
		this.#state = engine.add_state([g, s, d, b]);
		for (const ends of [[d, s, g, b, db], [b, s, g, d], [db, d], [sb, s]]) engine.add_state(ends);
		wholes.state[this.place] = this.#state;
		this.#size(engine);
	}

	temperature_update(engine) {
		this.#kelvin = this.#own === null ? engine.temperature : this.#own;
		const card = Bsim4.prepared(this.element, this.#kelvin);
		this.bank.cards[this.place] = card;
		this.bank.numbers.threshold[this.place] = card.vth0;
	}

	/*
		Another size, while it runs or at the next point of a DC sweep. As a capacitor of another value (Devices.js), it keeps its
		charges at that instant, for what the integration goes by is charges: what the new size holds more or less at the same
		voltages flows in the first step after it.
	*/
	update(element, engine) {
		this.element = element;
		this.temperature_update(engine);
		this.#size(engine);
		this.bank.forget(this.place);
	}

	sweep_accept() {
		const { vgs, vds, vbs, vdbs, vsbs } = this.bank.numbers;
		this.#swept = [[vgs[this.place], vds[this.place], vbs[this.place], vdbs[this.place], vsbs[this.place]]].concat(this.#swept.slice(0, 1));
	}

	sweep_start() {
		this.#swept = [];
	}

	/*
		voltage: drain minus source; current: into the drain; second: into the gate; currents: into all four; power: absorbed.
		vgs: the outer gate-source voltage. channel: what the panel tells about it: { region, threshold, overdrive, saturation,
		gm, gds, gmbs }, the threshold and the voltages as this type has them, so a PMOS's are below 0.
	*/
	measure(engine) {
		const [drain, gate, source, bulk] = this.nodes;
		const { numbers, cards } = this.bank;
		const { drain_conductance } = cards[this.place];
		const sign = numbers.sign[this.place];
		const many = numbers.many[this.place];
		const rate = (place) => engine.accepted[this.#state + 2 * place + 1];
		const outer_bulk = engine.voltage(bulk);
		const ig = sign * rate(0);
		const id = drain_conductance !== null ? (engine.voltage(drain) - engine.voltage(this.#drain)) * drain_conductance * many : sign * ((numbers.id[this.place] - numbers.ibd[this.place]) * many + rate(1));
		const ib = this.bulk_current(engine);
		const vds = engine.voltage(drain) - engine.voltage(source);
		const vgs = engine.voltage(gate) - engine.voltage(source);
		const vbs = outer_bulk - engine.voltage(source);
		const [threshold, overdrive, saturation] = [numbers.threshold[this.place], numbers.overdrive[this.place], numbers.saturation[this.place]];
		return {
			voltage: vds,
			current: id,
			second: ig,
			power: vds * id + vgs * ig + vbs * ib,
			currents: [id, ig, -id - ig - ib, ib],
			vgs: vgs,
			channel: {
				region: Bsim4.#region(numbers.vds[this.place], overdrive, saturation), threshold: sign * threshold, overdrive: sign * overdrive, saturation: sign * saturation,
				gm: numbers.gm[this.place] * many, gds: numbers.gds[this.place] * many, gmbs: numbers.gmbs[this.place] * many
			}
		};
	}

	// The current into the bulk, by the three resistances from its own node: a Body reads it too.
	bulk_current(engine) {
		const { pb, db, sb } = this.bank.cards[this.place].body;
		const bulk = engine.voltage(this.nodes[3]);
		return this.bank.numbers.many[this.place] * ((bulk - engine.voltage(this.#bulk)) * pb + (bulk - engine.voltage(this.#beside_drain)) * db + (bulk - engine.voltage(this.#beside_source)) * sb);
	}

	/*
		As ngspice-47's b4v5noi.c with TNOIMOD 1 and FNOIMOD 1. Thermal: of the five resistances in the bulk, of the drain's and
		the source's, and of the channel, whose noise reaches the gate's side too, by two numbers of the card for each
		(npart_beta, npart_theta), of which a part goes into the source's resistance. Flicker: by how many carriers the traps
		at the oxide take from the channel and give back (NOIA, NOIB, NOIC), and its frequency's power is EF.
	*/
	noise(engine) {
		const { numbers, cards } = this.bank;
		const at = cards[this.place];
		const vds = numbers.vds[this.place];
		const many = numbers.many[this.place];
		const kelvin = this.#kelvin;
		const forward = vds >= 0;
		// The channel once more where the last load had it: what is stored of it has not all that the noise takes.
		Bsim4.#work_out(at, numbers.vgs[this.place], vds, numbers.vbs[this.place], numbers.vdbs[this.place], numbers.vsbs[this.place], engine.options.gmin);
		const out = Bsim4.#out;
		const current = out.current;
		const drive = out.vgst_eff / out.esat_l;
		const beta = at.rnoia * (1 + drive * drive * at.tnoia * at.leff);
		const theta = at.rnoib * (1 + drive * drive * at.tnoib * at.leff);
		const sum = out.gm + out.gmbs + out.gds;
		const seen = beta * (out.gm + out.gmbs) + out.gds;
		const channel = (seen * seen - theta * theta * sum * sum) / out.conductance;
		const sources = [
			{ cause: "thermal", place: "channel", from: engine.row(this.#drain), to: engine.row(this.#source), density: Noise.thermal(kelvin, channel * many), power: 0 },
			{ cause: "flicker", place: '', from: engine.row(this.#drain), to: engine.row(this.#source), density: Bsim4Model.flicker(at, out, Math.abs(vds), current) * many, power: at.ef }
		];
		const resistances = [["drain resistance", at.drain_conductance, this.nodes[0], this.#drain, !forward], ["source resistance", at.source_conductance, this.nodes[2], this.#source, forward]];
		for (const [place, conductance, from, to, is_source] of resistances)
			if (conductance !== null) sources.push({ cause: "thermal", place: place, from: engine.row(from), to: engine.row(to), density: Noise.thermal(kelvin, many * (is_source ? conductance / (1 + theta * theta * conductance / out.conductance) : conductance)), power: 0 });
		for (const { from, to, term } of this.#resistances.slice(0, 5)) sources.push({ cause: "thermal", place: "bulk", from: engine.row(from), to: engine.row(to), density: Noise.thermal(kelvin, engine.terms[term]), power: 0 });
		return sources;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#own, this.#kelvin, this.#drain, this.#source, this.#bulk, this.#beside_drain, this.#beside_source, this.#resistances, this.#state, this.#swept];
	}

	set privates(values) {
		[this.#own, this.#kelvin, this.#drain, this.#source, this.#bulk, this.#beside_drain, this.#beside_source, this.#resistances, this.#state, this.#swept] = values;
	}


	/////////// Helpers

	/*
		What its size sets beside the numbers of the equations: how many alike there are, the resistances, in setup's order, and what
		its charges are measured against, as much as its gate holds at 1 V, some 1e-15 C. SPICE's CHGTOL, 1e-14 C, would hide errors in
		time as large as the charges themselves.
	*/
	#size(engine) {
		const { w, l, m = 1 } = this.element;
		const { coxe, body, drain_conductance, source_conductance } = this.bank.cards[this.place];
		this.bank.numbers.many[this.place] = m;
		const conductances = [body.pb, body.pd, body.ps, body.db, body.sb];
		if (drain_conductance !== null) conductances.push(drain_conductance);
		if (source_conductance !== null) conductances.push(source_conductance);
		for (const [index, conductance] of conductances.entries()) engine.terms[this.#resistances[index].term] = conductance * m;
		for (let place = 0; place < 5; place++) engine.size_state(this.#state + 2 * place, coxe * w * l * m);
	}
}

/*
	The current into the bulk of a transistor inside a chip. The transistor has four ends, and what is kept of an element in a run
	has room for two currents, its drain's and its gate's: this element is there for the third, and the source's is what the three
	leave. Netlist element: { id, kind: "body", nodes: [bulk, source], of }, of the transistor's id. It adds nothing to the
	circuit, and its power is in the transistor's.
*/
class Body {
	/////////////////////////// Object

	/////////// Variables

	id = '';
	nodes = null;

	#of = '';
	#transistor = null;


	/////////// APIs

	constructor(element) {
		this.id = element.id;
		this.nodes = element.nodes;
		this.#of = element.of;
	}

	setup() {}

	// Once every device is there: the transistor whose bulk it is.
	link(engine) {
		this.#transistor = engine.device(this.#of);
		if (!(this.#transistor instanceof Bsim4)) throw new Error(this.id + " is the body of " + this.#of + ", which is no transistor inside a chip.");
	}

	// voltage: the bulk minus the source; current: into the bulk; second: the transistor's gone_over; currents: none of its own.
	measure(engine) {
		return { voltage: engine.voltage(this.nodes[0]) - engine.voltage(this.nodes[1]), current: this.#transistor.bulk_current(engine), second: this.#transistor.gone_over, currents: [0, 0], power: 0 };
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#of, this.#transistor];
	}

	set privates(values) {
		[this.#of, this.#transistor] = values;
	}
}
