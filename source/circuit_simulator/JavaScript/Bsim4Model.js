/*
	circuit_simulator: the equations of BSIM4, a transistor inside a chip (roadmap step 9.9), without anything of the engine: Bsim4.js solves with them, and ChipTest.js and AnalysisTest.js hold them against ngspice.

	BSIM4 was developed by the BSIM Research Group of the Department of Electrical Engineering and Computer Sciences, University of California, Berkeley. What is here follows their code of BSIM4.5.0 as
	ngspice-47 has it (src/spicelib/devices/bsim4v5: b4v5temp.c, b4v5ld.c and b4v5noi.c), written anew in JavaScript:
	Copyright 2005 Regents of the University of California. All rights reserved. Authors: Weidong Liu, Xuemei Xi, Mohan Dunga, Ali Niknejad, Chenming Hu.
	Their terms of use allow it, with this notice and without any warranty; they ask that no charge is made for their code itself (B4TERMS_OF_USE in the same folder). The names of the parameters are those of
	the BSIM4.5.0 MOSFET Model User's Manual (X. Xi et al., University of California, Berkeley, 2004).

	Of all that BSIM4 can be told to compute, this is what SkyWater's kit asks for (options): the mobility of MOBMOD 0, the charges of CAPMOD 2 split 40 to 60 between drain and source (XPART 0), the resistance of drain
	and source partly in the channel's current and partly outside of it (RDSMOD 0 with RSH), five resistances in the bulk (RBODYMOD 1), junctions without breakdown (DIOMOD 1), noise with TNOIMOD 1 and FNOIMOD 1. No current
	goes through the gate's oxide (IGCMOD and IGBMOD 0), the gate and the channel answer at once (RGATEMOD, TRNQSMOD and ACNQSMOD 0), and the stress of a layout and the distance to a well's edge, for which a card
	has no place here, are left out. A PMOS is computed as an NMOS: who calls negates its voltages and currents.

	One line is BSIM4.6's (charges): how the drain's voltage counts for the charges follows the bulk's voltage. BSIM4.5.0 has a slip there, in the slope alone. The charges, and so every run in time, are the same with it; AC and
	noise differ by it from those of ngspice's 4.5, by less than a thousandth in every circuit tried (index.html, DECISIONS).
*/
class Bsim4Model {
	/////////////////////////// Static

	/////////// Variables

	// What a card of the kit switches on and off, as ngspice's .model takes it: what is computed here, and nothing else.
	static options = { level: 54, version: 4.5, binunit: 2, mobmod: 0, capmod: 2, rdsmod: 0, igcmod: 0, igbmod: 0, rbodymod: 1, rgatemod: 0, trnqsmod: 0, acnqsmod: 0, fnoimod: 1, tnoimod: 1, diomod: 1, tempmod: 0, permod: 1, geomod: 0, xpart: 0 };

	/*
		What a card holds, by BSIM's names in small letters: the numbers that every size shares, in BSIM's units (TNOM in °C,
		VFB null where the card gives none), and those that follow a transistor's size, each P + LP / Leff + WP / Weff +
		PP / (Leff Weff) with the card's four numbers (vth0, lvth0, wvth0 and pvth0).
	*/
	static shared = ["tnom", "toxe", "toxm", "dtox", "epsrox", "xl", "xw", "lint", "wint", "dlc", "dwc", "rdswmin", "voffl", "pditsl", "vfb", "cgdo", "cgso", "cgbo", "rsh", "gbmin", "rbdb", "rbpb", "rbpd", "rbps", "rbsb", "noia", "noib", "noic", "em", "ef", "lintnoi", "tnoia", "tnoib", "rnoia", "rnoib", "njs", "xtis", "jss", "jsws", "jswgs", "ijthsfwd", "cjs", "cjsws", "cjswgs", "tcj", "tcjsw", "tcjswg", "pbs", "pbsws", "pbswgs", "tpb", "tpbsw", "tpbswg", "mjs", "mjsws", "mjswgs"];
	static sized = ["a0", "a1", "a2", "acde", "agidl", "ags", "alpha0", "alpha1", "at", "b0", "b1", "beta0", "bgidl", "cdsc", "cdscb", "cdscd", "cf", "cgdl", "cgidl", "cgsl", "cit", "ckappas", "clc", "cle", "delta", "drout", "dsub", "dvt0", "dvt0w", "dvt1", "dvt1w", "dvt2", "dvt2w", "dwb", "dwg", "egidl", "eta0", "etab", "fprout", "k1", "k2", "k3", "k3b", "keta", "kt1", "kt1l", "kt2", "lp", "lpe0", "lpeb", "minv", "moin", "ndep", "nfactor", "ngate", "noff", "nsd", "pclm", "pdiblc1", "pdiblc2", "pdiblcb", "pdits", "pditsd", "phin", "prt", "prwb", "prwg", "pscbe1", "pscbe2", "pvag", "rdsw", "u0", "ua", "ua1", "ub", "ub1", "uc", "uc1", "ud", "up", "ute", "vbm", "voff", "voffcv", "vsat", "vth0", "w0", "wr", "xj"];

	/*
		The model's own constants, as b4v5ld.c and b4v5temp.c write them, and not Physics.js's: the kit's numbers were fitted
		with these. Permittivities in F/m, the electron's charge in C, Boltzmann's constant over that charge in V/K. The gate's
		polysilicon has the charge that ngspice-47 takes everywhere else (const.h).
	*/
	static #vacuum = 8.85418e-12;
	static #silicon = 1.03594e-10;
	static #charge = 1.60219e-19;
	static #gate_charge = 1.6021766208e-19;
	static #kelvin_volts = 8.617087e-5;
	static #pi = 3.141592654;

	// Past this exponent the model takes a constant in place of an exponential, and what e to it and to minus it are.
	static #exponent = 34;
	static #largest = 5.834617425e14;
	static #smallest = 1.713908431e-15;

	// How softly the charges go from one region to the next, in V (DELTA_1, DELTA_3 and DELTA_4).
	static #soft = 0.02;


	/////////// APIs

	/*
		The numbers of one transistor at one temperature (b4v5temp.c), which every solution takes and which only another
		size, another card or another temperature changes. shape: w and l in m, w that of all nf fingers together; ad and
		as, the areas of drain and source in m², pd and ps their perimeters in m; nrd and nrs, how many squares their
		resistance has, and rsh, that of one square in Ω; delvto, what is added to the threshold in V.
		ends: the temperature in kelvin at which vsat, the top speed of the carriers, is 0. From there on it has no equations, and b4v5check.c refuses it (Bsim4.ended).
	*/
	static prepare(card, shape, kelvin) {
		const vacuum = Bsim4Model.#vacuum;
		const silicon = Bsim4Model.#silicon;
		const charge = Bsim4Model.#charge;
		const sign = card.type === "PMOS" ? -1 : 1;
		const fingers = shape.nf;
		const nominal = card.tnom + 273.15;
		const ratio = kelvin / nominal;
		const warmer = kelvin - nominal;
		const toxe = card.toxe;
		const toxp = card.toxe - card.dtox;
		const coxe = card.epsrox * vacuum / toxe;
		const coxp = card.epsrox * vacuum / toxp;
		const vt = Bsim4Model.#kelvin_volts * kelvin;
		const vt0 = Bsim4Model.#kelvin_volts * nominal;
		const gap0 = 1.16 - 7.02e-4 * nominal * nominal / (nominal + 1108);
		const gap = 1.16 - 7.02e-4 * kelvin * kelvin / (kelvin + 1108);
		const intrinsic = 1.45e10 * (nominal / 300.15) * Math.sqrt(nominal / 300.15) * Math.exp(21.5565981 - gap0 / (2 * vt0));

		// The size that conducts, the one that stores charge, and the junctions' width along the gate.
		const drawn_l = shape.l + card.xl;
		const drawn_w = shape.w / fingers + card.xw;
		const leff = drawn_l - 2 * card.lint;
		const weff = drawn_w - 2 * card.wint;
		const leff_cv = drawn_l - 2 * card.dlc;
		const weff_cv = drawn_w - 2 * card.dwc;
		const weff_cj = weff_cv;
		if (!(leff > 0 && weff > 0 && leff_cv > 0 && weff_cv > 0)) throw new Error("BSIM4: a transistor of this size has no channel left.");
		const by_l = 1 / leff;
		const by_w = 1 / weff;
		const by_both = 1 / (leff * weff);
		const p = {};
		for (const name of Bsim4Model.sized) p[name] = card[name] + (card['l' + name] || 0) * by_l + (card['w' + name] || 0) * by_w + (card['p' + name] || 0) * by_both;

		// With the temperature (TEMPMOD 0).
		const over = ratio - 1;
		const ua = p.ua + p.ua1 * over;
		const ub = p.ub + p.ub1 * over;
		const uc = p.uc + p.uc1 * over;
		const vsat = p.vsat - p.at * over;
		const narrow = Math.pow(weff_cj * 1e6, p.wr) * fingers;
		const rds0 = (p.rdsw + p.prt * over) * fingers / narrow;
		const rdswmin = (card.rdswmin + p.prt * over) * fingers / narrow;
		const u0 = (p.u0 > 1 ? p.u0 / 1e4 : p.u0) * (1 - p.up * Math.exp(-leff / p.lp)) * Math.pow(ratio, p.ute);

		// The channel's potentials at no bias.
		const phi = vt0 * Math.log(p.ndep / intrinsic) + p.phin + 0.4;
		const root_phi = Math.sqrt(phi);
		const xdep0 = Math.sqrt(2 * silicon / (charge * p.ndep * 1e6)) * root_phi;
		const litl = Math.sqrt(3 * p.xj * toxe);
		const vbi = vt0 * Math.log(p.nsd * p.ndep / (intrinsic * intrinsic));
		const k1ox = p.k1 * toxe / card.toxm;
		const k2ox = p.k2 * toxe / card.toxm;
		const factor = Math.sqrt(silicon / (card.epsrox * vacuum) * toxe);
		const length = Math.sqrt(silicon / (card.epsrox * vacuum) * toxe * xdep0);
		const theta_vb0 = Bsim4Model.#decay(p.dsub * leff / length);
		const theta_rout = p.pdiblc1 * Bsim4Model.#decay(p.drout * leff / length) + p.pdiblc2;
		const lpe0 = Math.sqrt(1 + p.lpe0 / leff);
		const vth_narrow = toxe * phi / (weff + p.w0);

		// The threshold without a bias, as its card and the transistor's own shift have it, and flat band.
		const vth0 = sign * (p.vth0 + shape.delvto);
		const vfb = (card.vfb === null ? sign * p.vth0 - phi - p.k1 * root_phi : card.vfb) + sign * shape.delvto;
		const by_short = p.dvt0 * Bsim4Model.#decay(p.dvt1 * leff / (factor * Math.sqrt(xdep0))) * (vbi - phi);
		const by_narrow = p.dvt0w * Bsim4Model.#decay(p.dvt1w * weff * leff / (factor * Math.sqrt(xdep0))) * (vbi - phi);
		const warm = (p.kt1 + p.kt1l / leff) * over;
		const vfbzb = -by_narrow - by_short + p.k3 * vth_narrow + (k1ox * (lpe0 - 1) * root_phi + warm) - phi - p.k1 * root_phi + vth0;
		let vbsc = -30;
		if (p.k2 < 0) vbsc = Math.max(-30, Math.min(-3, 0.9 * (phi - (0.5 * p.k1 / p.k2) * (0.5 * p.k1 / p.k2))));
		vbsc = Math.min(vbsc, p.vbm);

		return {
			sign: sign,
			fingers: fingers,
			kelvin: kelvin,
			vt: vt,
			over: over,
			toxe: toxe,
			coxe: coxe,
			coxp: coxp,
			toxp: toxp,
			leff: leff,
			weff: weff,
			weff_cv: weff_cv,
			weff_cj: weff_cj,
			phi: phi,
			root_phi: root_phi,
			vbsc: vbsc,
			vth0: vth0,
			vfb: vfb,
			vfbzb: vfbzb,
			vtfbphi2: Math.max(0, 4 * (vth0 - vfb - phi)),
			xdep0: xdep0,
			factor: factor,
			potential: vbi - phi,
			dvt0: p.dvt0,
			dvt1_l: p.dvt1 * leff,
			dvt2: p.dvt2,
			dvt0w: p.dvt0w,
			dvt1w_wl: p.dvt1w * weff * leff,
			dvt2w: p.dvt2w,
			k1: p.k1,
			k1ox: k1ox,
			k2ox: k2ox,
			k3: p.k3,
			k3b: p.k3b,
			vth_narrow: vth_narrow,
			vth_warm: k1ox * (lpe0 - 1) * root_phi,
			kt1: p.kt1 + p.kt1l / leff,
			kt2: p.kt2,
			lpe_vb: Math.sqrt(1 + p.lpeb / leff),
			eta0: p.eta0,
			etab: p.etab,
			theta_vb0: theta_vb0,
			nfactor: p.nfactor,
			cdsc: p.cdsc,
			cdscb: p.cdscb,
			cdscd: p.cdscd,
			cit: p.cit,
			cdep0: Math.sqrt(charge * silicon * p.ndep * 1e6 / 2 / phi),
			mstar: 0.5 + Math.atan(p.minv) / Bsim4Model.#pi,
			voffcbn: p.voff + card.voffl / leff,
			ngate: p.ngate,
			dwg: p.dwg,
			dwb: p.dwb,
			prwg: p.prwg,
			prwb: p.prwb,
			rds0: rds0,
			rdswmin: rdswmin,
			xj: p.xj,
			a0: p.a0,
			ags: p.ags,
			b0_w: p.b0 / (weff + p.b1),
			keta: p.keta,
			ua: ua,
			ub: ub,
			uc: uc,
			ud: p.ud,
			u0: u0,
			vsat: vsat,
			ends: nominal * (1 + p.vsat / p.at),
			a1: p.a1,
			a2: p.a2,
			delta: p.delta,
			fprout: p.fprout > 0 ? p.fprout * Math.sqrt(leff) : 0,
			pvag: p.pvag,
			pclm: p.pclm,
			litl: litl,
			theta_rout: theta_rout,
			pdiblcb: p.pdiblcb,
			pdits: p.pdits,
			pditsd: p.pditsd,
			pditsl: 1 + card.pditsl * leff,
			pscbe1: p.pscbe1 * litl,
			pscbe2: p.pscbe2,
			alpha: (p.alpha0 + p.alpha1 * leff) / leff,
			beta0: p.beta0,
			agidl: p.agidl * weff_cj,
			bgidl: p.bgidl,
			cgidl: p.cgidl,
			egidl: p.egidl,
			// The charges.
			cox_wl: coxe * weff_cv * leff_cv * fingers,
			noff: p.noff,
			voffcv: p.voffcv,
			acde: p.acde * Math.pow(p.ndep / 2e16, -0.25),
			ldeb: Math.sqrt(silicon * vt0 / (charge * p.ndep * 1e6)) / 3,
			moin: p.moin,
			abulk_cv: 1 + Math.pow(p.clc / leff_cv, p.cle),
			cgdo: (card.cgdo + p.cf) * weff_cv * fingers,
			cgso: (card.cgso + p.cf) * weff_cv * fingers,
			cgbo: card.cgbo * leff_cv * fingers,
			cgdl: p.cgdl * weff_cv * fingers,
			cgsl: p.cgsl * weff_cv * fingers,
			ckappa: p.ckappas,
			drain: Bsim4Model.#junction(card, shape.ad, shape.pd - weff_cj * fingers, weff_cj * fingers, kelvin, nominal, gap, gap0, vt, vt0),
			source: Bsim4Model.#junction(card, shape.as, shape.ps - weff_cj * fingers, weff_cj * fingers, kelvin, nominal, gap, gap0, vt, vt0),
			// The resistances outside the channel, as conductances; null where the drain or the source has none.
			drain_conductance: shape.rsh > 0 && shape.nrd > 0 ? 1 / (shape.rsh * shape.nrd) : null,
			source_conductance: shape.rsh > 0 && shape.nrs > 0 ? 1 / (shape.rsh * shape.nrs) : null,
			body: { db: Bsim4Model.#branch(card, card.rbdb), pb: Bsim4Model.#branch(card, card.rbpb), pd: Bsim4Model.#branch(card, card.rbpd), ps: Bsim4Model.#branch(card, card.rbps), sb: Bsim4Model.#branch(card, card.rbsb) },
			// What the noise takes.
			noia: card.noia,
			noib: card.noib,
			noic: card.noic,
			em: card.em,
			ef: card.ef,
			leff_noise: leff - 2 * card.lintnoi,
			tnoia: card.tnoia,
			tnoib: card.tnoib,
			rnoia: card.rnoia,
			rnoib: card.rnoib
		};
	}

	// The numbers of one bias, for channel and charges to write into: every name is there from the start, so that all transistors' have one form.
	static blank() {
		const names = ["gate", "gate_g", "current", "gm", "gds", "gmbs", "ionized", "ionized_g", "ionized_d", "ionized_b", "vth", "vth_d", "vth_b", 'n', "n_d", "n_b", "vgst", "vbs_eff", "vbs_eff_b", "a_bulk0", "a_bulk0_b", "a_bulk_level", "vgst_eff", "vdsat", "vds_eff", "mu_eff", "esat_l", "a_bulk", "beta", "g_ch", "rest", "conductance", "n_star", "qg", "qg_g", "qg_d", "qg_b", "qd", "qd_g", "qd_d", "qd_b", "qb", "qb_g", "qb_d", "qb_b"];
		const out = {};
		for (const name of names) out[name] = 0;
		return out;
	}

	/*
		The channel at one bias, with its drain and source as they are now, so vds is 0 or more: its current, what of it
		ionizes silicon at the drain and leaves by the bulk, and their slopes, into out. gate: the gate's voltage less what
		the depleted polysilicon takes, and gate_g its slope by VGS (poly_gate). As b4v5ld.c has it, with the equations'
		names from BSIM's manual; a name that ends in _g, _d or _b is the slope of the one before it by VGS, VDS or VBS, or,
		once vgst_eff is known, by vgst_eff, VDS and vbs_eff.
	*/
	static channel(at, gate, gate_g, vds, vbs, out) {
		const far = Bsim4Model.#exponent;
		const largest = Bsim4Model.#largest;
		const smallest = Bsim4Model.#smallest;
		const silicon = Bsim4Model.#silicon;
		const vt = at.vt;
		const leff = at.leff;

		// The bulk's voltage as the equations take it, held between VBSC and 0.95 PHI.
		let near = vbs - at.vbsc - 0.001;
		let root = Math.sqrt(near * near - 0.004 * at.vbsc);
		let vbs_eff = 0;
		let vbs_eff_b = 0;
		if (near >= 0) {
			vbs_eff = at.vbsc + 0.5 * (near + root);
			vbs_eff_b = 0.5 * (1 + near / root);
		}
		else {
			const share = -0.002 / (root - near);
			vbs_eff = at.vbsc * (1 + share);
			vbs_eff_b = share * at.vbsc / root;
		}
		const most = 0.95 * at.phi;
		near = most - vbs_eff - 0.001;
		root = Math.sqrt(near * near + 0.004 * most);
		vbs_eff = most - 0.5 * (near + root);
		vbs_eff_b *= 0.5 * (1 + near / root);
		const phis = at.phi - vbs_eff;
		const root_phis = Math.sqrt(phis);
		const root_phis_b = -0.5 / root_phis;
		const xdep = at.xdep0 * root_phis / at.root_phi;
		const xdep_b = at.xdep0 / at.root_phi * root_phis_b;
		const root_xdep = Math.sqrt(xdep);

		// The threshold: how far the ends reach into a short channel, and into a short and narrow one.
		let bend = at.dvt2 * vbs_eff;
		let factor = 1 + bend;
		let factor_b = at.dvt2;
		if (bend < -0.5) {
			const part = 1 / (3 + 8 * bend);
			factor = (1 + 3 * bend) * part;
			factor_b = at.dvt2 * part * part;
		}
		const lt = at.factor * root_xdep * factor;
		const lt_b = at.factor * (0.5 / root_xdep * factor * xdep_b + root_xdep * factor_b);
		bend = at.dvt2w * vbs_eff;
		factor = 1 + bend;
		factor_b = at.dvt2w;
		if (bend < -0.5) {
			const part = 1 / (3 + 8 * bend);
			factor = (1 + 3 * bend) * part;
			factor_b = at.dvt2w * part * part;
		}
		const ltw = at.factor * root_xdep * factor;
		const ltw_b = at.factor * (0.5 / root_xdep * factor * xdep_b + root_xdep * factor_b);
		let theta = 1 / (largest - 2);
		let theta_b = 0;
		let exponent = at.dvt1_l / lt;
		if (exponent < far) {
			const value = Math.exp(exponent);
			const less = value - 1;
			const under = less * less + 2 * value * smallest;
			theta = value / under;
			theta_b = -exponent * value * lt_b / lt * (under - 2 * value * (less + smallest)) / under / under;
		}
		let theta_w = 1 / (largest - 2);
		let theta_w_b = 0;
		exponent = at.dvt1w_wl / ltw;
		if (exponent < far) {
			const value = Math.exp(exponent);
			const less = value - 1;
			const under = less * less + 2 * value * smallest;
			theta_w = value / under;
			theta_w_b = -exponent * value * ltw_b / ltw * (under - 2 * value * (less + smallest)) / under / under;
		}
		// And how far the drain's voltage lowers the barrier (DIBL).
		let dibl = at.eta0 + at.etab * vbs_eff;
		let dibl_b = 1;
		if (dibl < 1e-4) {
			const part = 1 / (3 - 2e4 * dibl);
			dibl = (2e-4 - dibl) * part;
			dibl_b = part * part;
		}
		const vth_d = -dibl * at.theta_vb0;
		const vth = at.vth0 + (at.k1ox * root_phis - at.k1 * at.root_phi) * at.lpe_vb - at.k2ox * vbs_eff - at.dvt0 * theta * at.potential - at.dvt0w * theta_w * at.potential + (at.k3 + at.k3b * vbs_eff) * at.vth_narrow + (at.vth_warm + (at.kt1 + at.kt2 * vbs_eff) * at.over) + vth_d * vds;
		const vth_b = at.lpe_vb * at.k1ox * root_phis_b - at.k2ox - at.dvt0 * theta_b * at.potential - at.dvt0w * theta_w_b * at.potential + at.k3b * at.vth_narrow - at.etab * vds * at.theta_vb0 * dibl_b + at.kt2 * at.over;

		// The slope factor n of the subthreshold current.
		const cdep = silicon / xdep;
		const coupled = at.cdsc + at.cdscb * vbs_eff + at.cdscd * vds;
		const extra = (at.nfactor * cdep + coupled * theta + at.cit) / at.coxe;
		let n = 1 + extra;
		let n_b = (-at.nfactor * cdep / xdep * xdep_b + coupled * theta_b + at.cdscb * theta) / at.coxe;
		let n_d = at.cdscd * theta / at.coxe;
		if (extra < -0.5) {
			const part = 1 / (3 + 8 * extra);
			n = (1 + 3 * extra) * part;
			n_b *= part * part;
			n_d *= part * part;
		}

		// The gate's voltage past the threshold, and the one that every region's equations take, above 0 also below it.
		const vgst = gate - vth;
		const nvt = n * vt;
		const pulled = at.mstar * vgst;
		let top = 0;
		let top_g = 0;
		let top_d = 0;
		let top_b = 0;
		exponent = pulled / nvt;
		if (exponent > far) {
			top = pulled;
			top_g = at.mstar * gate_g;
			top_d = -vth_d * at.mstar;
			top_b = -vth_b * at.mstar;
		}
		else if (exponent < -far) {
			const least = vt * Math.log(1 + smallest);
			top = least * n;
			top_d = least * n_d;
			top_b = least * n_b;
		}
		else {
			const value = Math.exp(exponent);
			const soft = vt * Math.log(1 + value);
			top = n * soft;
			top_g = at.mstar * value / (1 + value);
			top_b = soft * n_b - top_g * (vth_b + vgst * n_b / n);
			top_d = soft * n_d - top_g * (vth_d + vgst * n_d / n);
			top_g *= gate_g;
		}
		let under = 0;
		let under_g = 0;
		let under_d = 0;
		let under_b = 0;
		const pushed = at.voffcbn - (1 - at.mstar) * vgst;
		exponent = pushed / nvt;
		if (exponent < -far || exponent > far) {
			const share = at.coxe * (exponent < 0 ? smallest : largest) / at.cdep0;
			under = at.mstar + share * n;
			under_d = n_d * share;
			under_b = n_b * share;
		}
		else {
			const value = Math.exp(exponent);
			const oxide = at.coxe / at.cdep0;
			const share = oxide * value;
			const moved = pushed * share / nvt;
			under = at.mstar + n * share;
			under_g = oxide * (at.mstar - 1) * value / vt;
			under_b = share * n_b - under_g * vth_b - moved * n_b;
			under_d = share * n_d - under_g * vth_d - moved * n_d;
			under_g *= gate_g;
		}
		const vgst_eff = top / under;
		const vgst_eff_g = (under * top_g - top * under_g) / (under * under);
		const vgst_eff_d = (under * top_d - top * under_d) / (under * under);
		const vgst_eff_b = (under * top_b - top * under_b) / (under * under);
		const vgst2vt = vgst_eff + 2 * vt;

		// The width, and the resistance that drain and source have under the gate's edge (RDSMOD 0).
		const spread = root_phis - at.root_phi;
		let w_eff = at.weff - 2 * (at.dwg * vgst_eff + at.dwb * spread);
		let w_eff_g = -2 * at.dwg;
		let w_eff_b = -2 * at.dwb * root_phis_b;
		if (w_eff < 2e-8) {
			const part = 1 / (6e-8 - 2 * w_eff);
			w_eff = 2e-8 * (4e-8 - w_eff) * part;
			w_eff_g *= part * part * 4e-16;
			w_eff_b *= part * part * 4e-16;
		}
		const opened = 1 + at.prwg * vgst_eff;
		const resisting = 1 / opened + at.prwb * spread;
		const resisting_root = Math.sqrt(resisting * resisting + 0.01);
		const half = at.rds0 * 0.5;
		const rds = at.rdswmin + (resisting + resisting_root) * half;
		const rds_g = half * (1 + resisting / resisting_root) * (-at.prwg / opened / opened);
		const rds_b = half * (1 + resisting / resisting_root) * (at.prwb * root_phis_b);

		// The bulk charge along the channel, that takes from the gate's.
		const doping = 0.5 * at.k1ox * at.lpe_vb / root_phis;
		const doped = doping + at.k2ox - at.k3b * at.vth_narrow;
		const doped_b = -doping / root_phis * root_phis_b;
		const ends = Math.sqrt(at.xj * xdep);
		const whole = leff + 2 * ends;
		const middle = leff / whole;
		const shape = at.a0 * middle + at.b0_w;
		const shape_b = -ends / whole / xdep * xdep_b;
		let a_bulk0 = 1 + doped * shape;
		let a_bulk0_b = doped * (at.a0 * middle) * shape_b + shape * doped_b;
		const by_gate = at.ags * at.a0 * (middle * middle * middle);
		let a_bulk_g = -doped * by_gate;
		let a_bulk = a_bulk0 + a_bulk_g * vgst_eff;
		let a_bulk_b = a_bulk0_b - by_gate * vgst_eff * (doped_b + 3 * doped * shape_b);
		if (a_bulk0 < 0.1) {
			const part = 1 / (3 - 20 * a_bulk0);
			a_bulk0 = (0.2 - a_bulk0) * part;
			a_bulk0_b *= part * part;
		}
		if (a_bulk < 0.1) {
			const part = 1 / (3 - 20 * a_bulk);
			a_bulk = (0.2 - a_bulk) * part;
			a_bulk_b *= part * part;
			a_bulk_g *= part * part;
		}
		// The flicker noise takes it as it is here, before the bulk's voltage (b4v5noi.c).
		out.a_bulk_level = a_bulk;
		const tilt = at.keta * vbs_eff;
		let tilted = 0;
		let tilted_b = 0;
		if (tilt >= -0.9) {
			tilted = 1 / (1 + tilt);
			tilted_b = -at.keta * tilted * tilted;
		}
		else {
			const part = 1 / (0.8 + tilt);
			tilted = (17 + 20 * tilt) * part;
			tilted_b = -at.keta * part * part;
		}
		a_bulk_g *= tilted;
		a_bulk_b = a_bulk_b * tilted + a_bulk * tilted_b;
		a_bulk0_b = a_bulk0_b * tilted + a_bulk0 * tilted_b;
		a_bulk *= tilted;
		a_bulk0 *= tilted;

		// The mobility (MOBMOD 0), which the field across the channel lowers.
		const field = (vgst_eff + vth + vth) / at.toxe;
		const rough = at.ua + at.uc * vbs_eff;
		const scattered = at.ud / field / field * vth * vth;
		const lowered = field * (rough + at.ub * field) + scattered;
		let lower = 1 + lowered;
		let lower_g = (rough + 2 * at.ub * field) / at.toxe - 2 * scattered / (vgst_eff + vth + vth);
		let lower_d = lower_g * 2 * vth_d;
		let lower_b = lower_g * 2 * vth_b + at.uc * field;
		if (lowered < -0.8) {
			const part = 1 / (7 + 10 * lowered);
			lower = (0.6 + lowered) * part;
			lower_g *= part * part;
			lower_d *= part * part;
			lower_b *= part * part;
		}
		const mu_eff = at.u0 / lower;
		const mu_eff_g = -mu_eff / lower * lower_g;
		const mu_eff_d = -mu_eff / lower * lower_d;
		const mu_eff_b = -mu_eff / lower * lower_b;

		// The drain voltage at which the carriers reach their highest speed.
		const w_v_cox = w_eff * at.vsat * at.coxe;
		const w_v_cox_r = w_v_cox * rds;
		const esat = 2 * at.vsat / mu_eff;
		const esat_l = esat * leff;
		const esat_l_g = -esat_l / mu_eff * mu_eff_g;
		const esat_l_d = -esat_l / mu_eff * mu_eff_d;
		const esat_l_b = -esat_l / mu_eff * mu_eff_b;
		let lambda = at.a2;
		let lambda_g = 0;
		if (at.a1 > 0) {
			const rest = 1 - at.a2;
			const less = rest - at.a1 * vgst_eff - 0.0001;
			const round = Math.sqrt(less * less + 0.0004 * rest);
			lambda = at.a2 + rest - 0.5 * (less + round);
			lambda_g = 0.5 * at.a1 * (1 + less / round);
		}
		else if (at.a1 < 0) {
			const less = at.a2 + at.a1 * vgst_eff - 0.0001;
			const round = Math.sqrt(less * less + 0.0004 * at.a2);
			lambda = 0.5 * (less + round);
			lambda_g = 0.5 * at.a1 * (1 + less / round);
		}
		const drop_g = (rds > 0 ? rds_g / rds : 0) + w_eff_g / w_eff;
		const drop_b = (rds > 0 ? rds_b / rds : 0) + w_eff_b / w_eff;
		let lambda_share = 0;
		let vdsat = 0;
		let vdsat_g = 0;
		let vdsat_d = 0;
		let vdsat_b = 0;
		if (rds === 0 && lambda === 1) {
			const share = 1 / (a_bulk * esat_l + vgst2vt);
			const square = share * share;
			const product = esat_l * vgst2vt;
			vdsat = product * share;
			vdsat_g = product * (-(a_bulk * esat_l_g + esat_l * a_bulk_g + 1) * square) + vgst2vt * share * esat_l_g + esat_l * share;
			vdsat_d = product * (-(a_bulk * esat_l_d) * square) + vgst2vt * share * esat_l_d;
			vdsat_b = product * (-(a_bulk * esat_l_b + a_bulk_b * esat_l) * square) + vgst2vt * share * esat_l_b;
		}
		else {
			lambda_share = lambda_g / (lambda * lambda);
			const t9 = a_bulk * w_v_cox_r;
			const t8 = a_bulk * t9;
			const t7 = vgst2vt * t9;
			const t6 = vgst2vt * w_v_cox_r;
			const a = 2 * a_bulk * (t9 - 1 + 1 / lambda);
			const a_g = 2 * (t8 * drop_g - a_bulk * lambda_share + (2 * t9 + 1 / lambda - 1) * a_bulk_g);
			const a_b = 2 * (t8 * (2 / a_bulk * a_bulk_b + drop_b) + (1 / lambda - 1) * a_bulk_b);
			const b = vgst2vt * (2 / lambda - 1) + a_bulk * esat_l + 3 * t7;
			const b_g = 2 / lambda - 1 - 2 * vgst2vt * lambda_share + a_bulk * esat_l_g + esat_l * a_bulk_g + 3 * (t9 + t7 * drop_g + t6 * a_bulk_g);
			const b_b = a_bulk * esat_l_b + esat_l * a_bulk_b + 3 * (t6 * a_bulk_b + t7 * drop_b);
			const b_d = a_bulk * esat_l_d;
			const c = vgst2vt * (esat_l + 2 * t6);
			const c_g = esat_l + vgst2vt * esat_l_g + t6 * (4 + 2 * vgst2vt * drop_g);
			const c_b = vgst2vt * (esat_l_b + 2 * t6 * drop_b);
			const c_d = vgst2vt * esat_l_d;
			const square = Math.sqrt(b * b - 2 * a * c);
			vdsat = (b - square) / a;
			vdsat_g = (b_g - (b * b_g - a_g * c - a * c_g) / square - vdsat * a_g) / a;
			vdsat_b = (b_b - (b * b_b - a_b * c - a * c_b) / square - vdsat * a_b) / a;
			vdsat_d = (b_d - (b * b_d - a * c_d) / square) / a;
		}

		// And the drain's voltage as far as it counts: VDS below it, and no more than vdsat.
		const short = vdsat - vds - at.delta;
		const round = Math.sqrt(short * short + 4 * at.delta * vdsat);
		const round_share = 2 * at.delta / round;
		const round_g = short / round * vdsat_g + round_share * vdsat_g;
		const round_d = short / round * (vdsat_d - 1) + round_share * vdsat_d;
		const round_b = short / round * vdsat_b + round_share * vdsat_b;
		let vds_eff = 0;
		let vds_eff_g = 0;
		let vds_eff_d = 0;
		let vds_eff_b = 0;
		if (short >= 0) {
			vds_eff = vdsat - 0.5 * (short + round);
			vds_eff_g = vdsat_g - 0.5 * (vdsat_g + round_g);
			vds_eff_d = vdsat_d - 0.5 * (vdsat_d - 1 + round_d);
			vds_eff_b = vdsat_b - 0.5 * (vdsat_b + round_b);
		}
		else {
			const t4 = 2 * at.delta / (round - short);
			const t6 = vdsat * t4 / (round - short);
			vds_eff = vdsat * (1 - t4);
			vds_eff_g = vdsat_g * (1 - t4) + t6 * (round_g - vdsat_g);
			vds_eff_d = vdsat_d * (1 - t4) + t6 * (round_d - (vdsat_d - 1));
			vds_eff_b = vdsat_b * (1 - t4) + t6 * (round_b - vdsat_b);
		}
		if (vds === 0) {
			vds_eff = 0;
			vds_eff_g = 0;
			vds_eff_b = 0;
		}
		if (vds_eff > vds) vds_eff = vds;
		const beyond = vds - vds_eff;

		// The voltage that the output resistance counts from.
		let va_sat = 0;
		let va_sat_g = 0;
		let va_sat_d = 0;
		let va_sat_b = 0;
		{
			const t4 = 1 - 0.5 * a_bulk * vdsat / vgst2vt;
			const t9 = w_v_cox_r * vgst_eff;
			const t8 = t9 / vgst2vt;
			const t7 = 2 * w_v_cox_r * t4;
			const sum = esat_l + vdsat + 2 * t9 * t4;
			const sum_g = esat_l_g + vdsat_g + t7 * (1 + drop_g * vgst_eff) - t8 * (a_bulk * vdsat_g - a_bulk * vdsat / vgst2vt + vdsat * a_bulk_g);
			const sum_b = esat_l_b + vdsat_b + t7 * drop_b * vgst_eff - t8 * (a_bulk_b * vdsat + a_bulk * vdsat_b);
			const sum_d = esat_l_d + vdsat_d - t8 * a_bulk * vdsat_d;
			const bulked = w_v_cox_r * a_bulk;
			const share = 2 / lambda - 1 + bulked;
			const share_g = -2 * lambda_share + w_v_cox_r * (a_bulk * drop_g + a_bulk_g);
			const share_b = a_bulk_b * w_v_cox_r + bulked * drop_b;
			va_sat = sum / share;
			va_sat_g = (sum_g - va_sat * share_g) / share;
			va_sat_b = (sum_b - va_sat * share_b) / share;
			va_sat_d = sum_d / share;
		}

		// The current per volt of vds_eff in the linear region; the charge lies a little below the oxide.
		const thick = 2e8 * at.toxp;
		const deep = (vgst_eff + at.vtfbphi2) / thick;
		const deep_power = Math.exp(0.7 * Math.log(deep));
		const centroid = 1.9e-9 / (1 + deep_power);
		const centroid_g = -centroid * (0.7 * deep_power / deep) / thick / (1 + deep_power);
		const cox_eff = silicon * at.coxp / (silicon + at.coxp * centroid);
		const cox_eff_g = -cox_eff * cox_eff * centroid_g / silicon;
		const cox_w_l = cox_eff * w_eff / leff;
		const beta = mu_eff * cox_w_l;
		const beta_g = cox_w_l * mu_eff_g + mu_eff / leff * (w_eff * cox_eff_g + cox_eff * w_eff_g);
		const beta_d = cox_w_l * mu_eff_d;
		const beta_b = cox_w_l * mu_eff_b + mu_eff / leff * cox_eff * w_eff_b;
		const left = 1 - 0.5 * vds_eff * (a_bulk / vgst2vt);
		const left_g = -0.5 * (a_bulk * vds_eff_g - a_bulk * vds_eff / vgst2vt + vds_eff * a_bulk_g) / vgst2vt;
		const left_d = -0.5 * a_bulk * vds_eff_d / vgst2vt;
		const left_b = -0.5 * (a_bulk * vds_eff_b + a_bulk_b * vds_eff) / vgst2vt;
		const charged = vgst_eff * left;
		const slowed = 1 + vds_eff / esat_l;
		const g_ch = beta * charged / slowed;
		const g_ch_g = (beta * (vgst_eff * left_g + left) + charged * beta_g - g_ch * ((vds_eff_g - vds_eff / esat_l * esat_l_g) / esat_l)) / slowed;
		const g_ch_d = (beta * (vgst_eff * left_d) + charged * beta_d - g_ch * ((vds_eff_d - vds_eff / esat_l * esat_l_d) / esat_l)) / slowed;
		const g_ch_b = (beta * (vgst_eff * left_b) + charged * beta_b - g_ch * ((vds_eff_b - vds_eff / esat_l * esat_l_b) / esat_l)) / slowed;
		const series = 1 + g_ch * rds;
		const idl = g_ch / series;
		const passed = (1 - idl * rds) / series;
		const idl_g = passed * g_ch_g - idl * idl * rds_g;
		const idl_d = passed * g_ch_d;
		const idl_b = passed * g_ch_b - idl * idl * rds_b;

		// What makes the current go on rising past vdsat: a shorter channel, the drain's pull on the barrier, and the bulk's own current.
		let fp = 1;
		let fp_g = 0;
		if (at.fprout > 0) {
			const share = at.fprout / vgst2vt;
			fp = 1 / (1 + share);
			fp_g = fp * fp * share / vgst2vt;
		}
		const pvag = at.pvag / esat_l;
		const pvag_g = pvag * (1 - vgst_eff * esat_l_g / esat_l);
		let gate_term = 1 + pvag * vgst_eff;
		let gate_term_g = pvag_g;
		let gate_term_b = -pvag * vgst_eff * esat_l_b / esat_l;
		let gate_term_d = -pvag * vgst_eff * esat_l_d / esat_l;
		if (pvag * vgst_eff <= -0.9) {
			const part = 1 / (17 + 20 * (pvag * vgst_eff));
			gate_term = (0.8 + pvag * vgst_eff) * part;
			gate_term_g *= part * part;
			gate_term_b *= part * part;
			gate_term_d *= part * part;
		}
		let c_clm = largest;
		let c_clm_g = 0;
		let c_clm_d = 0;
		let c_clm_b = 0;
		let va_clm = largest;
		let va_clm_g = 0;
		let va_clm_d = 0;
		let va_clm_b = 0;
		if (at.pclm > smallest && beyond > 1e-10) {
			const t0 = 1 + rds * idl;
			const t0_g = rds_g * idl + rds * idl_g;
			const t0_d = rds * idl_d;
			const t0_b = rds_b * idl + rds * idl_b;
			const t2 = vdsat / esat;
			const t1 = leff + t2;
			const t1_g = (vdsat_g - t2 * esat_l_g / leff) / esat;
			const t1_d = (vdsat_d - t2 * esat_l_d / leff) / esat;
			const t1_b = (vdsat_b - t2 * esat_l_b / leff) / esat;
			c_clm = fp * gate_term * t0 * t1 / (at.pclm * at.litl);
			c_clm_g = c_clm * (fp_g / fp + gate_term_g / gate_term + t0_g / t0 + t1_g / t1);
			c_clm_b = c_clm * (gate_term_b / gate_term + t0_b / t0 + t1_b / t1);
			c_clm_d = c_clm * (gate_term_d / gate_term + t0_d / t0 + t1_d / t1);
			va_clm = c_clm * beyond;
			va_clm_g = c_clm_g * beyond - vds_eff_g * c_clm;
			va_clm_b = c_clm_b * beyond - vds_eff_b * c_clm;
			va_clm_d = c_clm_d * beyond + (1 - vds_eff_d) * c_clm;
		}
		let va_dibl = largest;
		let va_dibl_g = 0;
		let va_dibl_d = 0;
		let va_dibl_b = 0;
		if (at.theta_rout > smallest) {
			const t8 = a_bulk * vdsat;
			const t0 = vgst2vt * t8;
			const t0_g = vgst2vt * a_bulk * vdsat_g + t8 + vgst2vt * vdsat * a_bulk_g;
			const t0_b = vgst2vt * (a_bulk_b * vdsat + a_bulk * vdsat_b);
			const t0_d = vgst2vt * a_bulk * vdsat_d;
			const t1 = vgst2vt + t8;
			const t1_g = 1 + a_bulk * vdsat_g + vdsat * a_bulk_g;
			const t1_b = a_bulk * vdsat_b + a_bulk_b * vdsat;
			const t1_d = a_bulk * vdsat_d;
			va_dibl = (vgst2vt - t0 / t1) / at.theta_rout;
			va_dibl_g = (1 - t0_g / t1 + t0 * t1_g / (t1 * t1)) / at.theta_rout;
			va_dibl_b = (-t0_b / t1 + t0 * t1_b / (t1 * t1)) / at.theta_rout;
			va_dibl_d = (-t0_d / t1 + t0 * t1_d / (t1 * t1)) / at.theta_rout;
			const t7 = at.pdiblcb * vbs_eff;
			if (t7 >= -0.9) {
				const t3 = 1 / (1 + t7);
				va_dibl *= t3;
				va_dibl_g *= t3;
				va_dibl_b = (va_dibl_b - va_dibl * at.pdiblcb) * t3;
				va_dibl_d *= t3;
			}
			else {
				const t4 = 1 / (0.8 + t7);
				const t3 = (17 + 20 * t7) * t4;
				va_dibl_g *= t3;
				va_dibl_b = va_dibl_b * t3 - va_dibl * at.pdiblcb * t4 * t4;
				va_dibl_d *= t3;
				va_dibl *= t3;
			}
			va_dibl_g = va_dibl_g * gate_term + va_dibl * gate_term_g;
			va_dibl_b = va_dibl_b * gate_term + va_dibl * gate_term_b;
			va_dibl_d = va_dibl_d * gate_term + va_dibl * gate_term_d;
			va_dibl *= gate_term;
		}
		let va_dits = largest;
		let va_dits_g = 0;
		let va_dits_d = 0;
		if (at.pdits > smallest) {
			const high = at.pditsd * vds > far;
			const value = high ? largest : Math.exp(at.pditsd * vds);
			va_dits = (1 + at.pditsl * value) / at.pdits;
			va_dits_g = va_dits * fp_g;
			va_dits_d = high ? 0 : fp * at.pditsl * (value * at.pditsd) / at.pdits;
			va_dits *= fp;
		}
		let va_scbe = largest;
		let va_scbe_g = 0;
		let va_scbe_d = 0;
		let va_scbe_b = 0;
		if (at.pscbe2 > 0) {
			va_scbe = largest * leff / at.pscbe2;
			if (beyond > at.pscbe1 / far) {
				const t0 = at.pscbe1 / beyond;
				va_scbe = leff * Math.exp(t0) / at.pscbe2;
				const t1 = t0 * va_scbe / beyond;
				va_scbe_g = t1 * vds_eff_g;
				va_scbe_d = -t1 * (1 - vds_eff_d);
				va_scbe_b = t1 * vds_eff_b;
			}
		}

		// One after the other: DIBL, the pocket implants' share, and the shorter channel.
		let share = beyond / va_dibl;
		let ids = idl * (1 + share);
		let ids_g = (1 + share) * idl_g - idl * (vds_eff_g + share * va_dibl_g) / va_dibl;
		let ids_d = (1 + share) * idl_d + idl * (1 - vds_eff_d - share * va_dibl_d) / va_dibl;
		let ids_b = (1 + share) * idl_b - idl * (vds_eff_b + share * va_dibl_b) / va_dibl;
		share = beyond / va_dits;
		ids_g = (1 + share) * ids_g - ids * (vds_eff_g + share * va_dits_g) / va_dits;
		ids_d = (1 + share) * ids_d + ids * (1 - vds_eff_d - share * va_dits_d) / va_dits;
		ids_b = (1 + share) * ids_b - ids * vds_eff_b / va_dits;
		ids *= 1 + share;
		{
			const va = va_sat + va_clm;
			const longer = Math.log(va / va_sat);
			const longer_g = (va_sat_g + va_clm_g) / va - va_sat_g / va_sat;
			const longer_b = (va_sat_b + va_clm_b) / va - va_sat_b / va_sat;
			const longer_d = (va_sat_d + va_clm_d) / va - va_sat_d / va_sat;
			const rise = longer / c_clm;
			ids_g = ids_g * (1 + rise) + ids * ((longer_g - rise * c_clm_g) / c_clm);
			ids_b = ids_b * (1 + rise) + ids * ((longer_b - rise * c_clm_b) / c_clm);
			ids_d = ids_d * (1 + rise) + ids * ((longer_d - rise * c_clm_d) / c_clm);
			ids *= 1 + rise;
		}

		// The holes that fast electrons knock out near the drain, which leave by the bulk.
		let ionized = 0;
		let ionized_g = 0;
		let ionized_d = 0;
		let ionized_b = 0;
		if (at.alpha > 0 && at.beta0 > 0) {
			let part = 0;
			let part_g = 0;
			let part_d = 0;
			let part_b = 0;
			if (beyond > at.beta0 / far) {
				const t0 = -at.beta0 / beyond;
				part = at.alpha * beyond * Math.exp(t0);
				const t3 = part / beyond * (t0 - 1);
				part_g = t3 * vds_eff_g;
				part_d = t3 * (vds_eff_d - 1);
				part_b = t3 * vds_eff_b;
			}
			else {
				const t3 = at.alpha * smallest;
				part = t3 * beyond;
				part_g = -t3 * vds_eff_g;
				part_d = t3 * (1 - vds_eff_d);
				part_b = -t3 * vds_eff_b;
			}
			const flow = ids * vds_eff;
			ionized = part * flow;
			ionized_g = part * (ids_g * vds_eff + ids * vds_eff_g) + flow * part_g;
			ionized_d = part * (ids_d * vds_eff + ids * vds_eff_d) + flow * part_d;
			ionized_b = part * (ids_b * vds_eff + ids * vds_eff_b) + flow * part_b;
			ionized_d += ionized_g * vgst_eff_d;
			ionized_b += ionized_g * vgst_eff_b;
			ionized_g *= vgst_eff_g;
			ionized_b *= vbs_eff_b;
		}

		// And that they in turn lower the threshold by; then the slopes by the three voltages themselves.
		share = beyond / va_scbe;
		const all_g = (1 + share) * ids_g - ids * (vds_eff_g + share * va_scbe_g) / va_scbe;
		const all_d = (1 + share) * ids_d + ids * (1 - vds_eff_d - share * va_scbe_d) / va_scbe;
		const all_b = (1 + share) * ids_b - ids * (vds_eff_b + share * va_scbe_b) / va_scbe;
		ids *= 1 + share;
		const fingers = at.fingers;
		out.current = ids * vds_eff * fingers;
		out.gm = (ids * vds_eff_g + vds_eff * all_g) * vgst_eff_g * fingers;
		out.gds = (ids * (vds_eff_d + vds_eff_g * vgst_eff_d) + vds_eff * (all_d + all_g * vgst_eff_d)) * fingers;
		out.gmbs = (ids * (vds_eff_b + vds_eff_g * vgst_eff_b) + vds_eff * (all_b + all_g * vgst_eff_b)) * vbs_eff_b * fingers;
		out.ionized = ionized * fingers;
		out.ionized_g = ionized_g * fingers;
		out.ionized_d = ionized_d * fingers;
		out.ionized_b = ionized_b * fingers;
		out.vth = vth;
		out.vth_d = vth_d;
		out.vth_b = vth_b;
		out.n = n;
		out.n_d = n_d;
		out.n_b = n_b;
		out.vgst = vgst;
		out.gate = gate;
		out.gate_g = gate_g;
		out.vbs_eff = vbs_eff;
		out.vbs_eff_b = vbs_eff_b;
		out.a_bulk0 = a_bulk0;
		out.a_bulk0_b = a_bulk0_b;
		// What the panel and an explanation show, and what the noise takes: g_ch is what BSIM4 has in its middle, and rest the factor of all that comes after it.
		out.beta = beta * fingers;
		out.g_ch = g_ch * fingers;
		out.rest = g_ch > 0 ? ids / g_ch : 1;
		out.vgst_eff = vgst_eff;
		out.vdsat = vdsat;
		out.vds_eff = vds_eff;
		out.mu_eff = mu_eff;
		out.esat_l = esat_l;
		out.a_bulk = a_bulk;
		out.conductance = Math.max(ids, 1e-9) * fingers;
		out.n_star = vt / Bsim4Model.#charge * (at.coxe + cdep + at.cit);
	}

	/*
		The charges of the gate, the drain and the bulk at the bias of the last channel, the source's being minus their sum,
		and their slopes by VGS, VDS and VBS, into out (CAPMOD 2, the charge-thickness model, with XPART 0: in saturation
		the drain has 40 % of the channel's charge and the source 60 %).
	*/
	static charges(at, vds, out) {
		const far = Bsim4Model.#exponent;
		const largest = Bsim4Model.#largest;
		const smallest = Bsim4Model.#smallest;
		const silicon = Bsim4Model.#silicon;
		const soft = Bsim4Model.#soft;
		const vt = at.vt;
		const gate = out.gate;
		const gate_g = out.gate_g;
		const vth_d = out.vth_d;
		const vth_b = out.vth_b;
		const vbs = out.vbs_eff;

		// The overdrive as the charges take it, softer below the threshold than the current's (NOFF, VOFFCV).
		const noff = out.n * at.noff;
		const noff_d = at.noff * out.n_d;
		const noff_b = at.noff * out.n_b;
		const nvt = vt * noff;
		const past = out.vgst - at.voffcv;
		let vgst = 0;
		let vgst_g = 0;
		let vgst_d = 0;
		let vgst_b = 0;
		if (past / nvt > far) {
			vgst = past;
			vgst_g = gate_g;
			vgst_d = -vth_d;
			vgst_b = -vth_b;
		}
		else if (past / nvt < -far) {
			vgst = nvt * Math.log(1 + smallest);
			vgst_d = vgst / noff * noff_d;
			vgst_b = vgst / noff * noff_b;
		}
		else {
			const value = Math.exp(past / nvt);
			const share = value / (1 + value);
			vgst = nvt * Math.log(1 + value);
			vgst_d = -share * (vth_d + past / noff * noff_d) + vgst / noff * noff_d;
			vgst_b = -share * (vth_b + past / noff * noff_b) + vgst / noff * noff_b;
			vgst_g = share * gate_g;
		}

		// The gate's voltage up to flat band, and how deep holes that gather under the oxide lie.
		let v3 = at.vfbzb - gate + vbs - soft;
		let root = Math.sqrt(v3 * v3 + 4 * soft * Math.abs(at.vfbzb));
		let part = 0.5 * (1 + v3 / root);
		const vfb = at.vfbzb - 0.5 * (v3 + root);
		const vfb_g = part * gate_g;
		const vfb_b = -part;
		const thick = 1e8 * at.toxp;
		let centroid = 0;
		let centroid_g = 0;
		let centroid_b = 0;
		const exponent = (gate - vbs - at.vfbzb) / thick * at.acde;
		if (exponent > -far && exponent < far) {
			centroid = at.ldeb * Math.exp(exponent);
			centroid_g = at.acde * centroid * (gate_g / thick);
			centroid_b = at.acde * centroid * (-1 / thick);
		}
		else centroid = at.ldeb * (exponent < 0 ? smallest : largest);
		const link = 1e-3 * at.toxp;
		v3 = at.ldeb - centroid - link;
		root = Math.sqrt(v3 * v3 + 4 * link * at.ldeb);
		centroid = at.ldeb - 0.5 * (v3 + root);
		part = 0.5 * (1 + v3 / root);
		centroid_g *= part;
		centroid_b *= part;
		let deep = silicon / centroid;
		part = at.coxp / (at.coxp + deep);
		let cox = part * deep;
		let cox_x = part * part * (-deep / centroid);
		let cox_g = cox_x * centroid_g;
		let cox_b = cox_x * centroid_b;
		let whole = at.cox_wl * cox / at.coxe;
		const gathered = whole * (vfb - at.vfbzb);
		const gathered_g = whole * vfb_g + gathered / cox * cox_g;
		const gathered_b = whole * vfb_b + gathered / cox * cox_b;

		// The bulk's charge before the channel forms.
		const half = 0.5 * at.k1ox;
		const drop = gate - vfb - vbs - vgst;
		let square = 0;
		let slope = 0;
		if (at.k1ox !== 0) {
			if (drop < 0) {
				square = half + drop / at.k1ox;
				slope = whole;
			}
			else {
				square = Math.sqrt(half * half + drop);
				slope = whole * half / square;
			}
		}
		const depleted = whole * at.k1ox * (square - half);
		const depleted_g = slope * (gate_g - vfb_g - vgst_g) + depleted / cox * cox_g;
		const depleted_d = -slope * vgst_d;
		const depleted_b = -slope * (vfb_b + 1 + vgst_b) + depleted / cox * cox_b;

		// The surface's potential goes on rising a little with the gate past the threshold.
		let scale = 0.25 * at.moin * vt;
		let base = 0.5 * at.root_phi;
		if (at.k1ox > 0) {
			scale = at.moin * vt * at.k1ox * at.k1ox;
			base = at.k1ox * at.root_phi;
		}
		const wide = 2 * base + vgst;
		const rise = vt * Math.log(1 + wide * vgst / scale);
		const rise_x = 2 * vt * (wide - base) / (scale + wide * vgst);
		const less = vgst - rise - 0.001;
		root = Math.sqrt(less * less + vgst * 0.004);
		const drive = 0.5 * (less + root);
		const drive_x = 0.5 * (1 - rise_x + (less * (1 - rise_x) + 0.002) / root);

		// How deep the channel's electrons lie.
		const deeper = 2 * thick;
		const field = (vgst + at.vtfbphi2) / deeper;
		const power = Math.exp(0.7 * Math.log(field));
		centroid = 1.9e-9 / (1 + power);
		const centroid_x = -centroid * (0.7 * power / (field * deeper)) / (1 + power);
		deep = silicon / centroid;
		part = at.coxp / (at.coxp + deep);
		cox = part * deep;
		cox_x = part * part * (-deep / centroid) * centroid_x;
		cox_g = cox_x * vgst_g;
		const cox_d = cox_x * vgst_d;
		cox_b = cox_x * vgst_b;
		whole = at.cox_wl * cox / at.coxe;

		// The drain's voltage as far as it counts, for the charges.
		const a_bulk = out.a_bulk0 * at.abulk_cv;
		const a_bulk_b = at.abulk_cv * out.a_bulk0_b;
		const vdsat = drive / a_bulk;
		const vdsat_x = drive_x / a_bulk;
		const vdsat_b = -vdsat * a_bulk_b / a_bulk;
		const short = vdsat - vds - soft;
		root = Math.sqrt(short * short + 4 * soft * vdsat);
		const root_x = (short + 2 * soft) / root * vdsat_x;
		const root_d = -short / root;
		const root_b = (short + 2 * soft) / root * vdsat_b;
		let vds_eff = 0;
		let vds_eff_x = 0;
		let vds_eff_d = 0;
		let vds_eff_b = 0;
		if (short >= 0) {
			vds_eff = vdsat - 0.5 * (short + root);
			vds_eff_x = 0.5 * (vdsat_x - root_x);
			vds_eff_d = 0.5 * (1 - root_d);
			vds_eff_b = 0.5 * (vdsat_b - root_b);
		}
		else {
			const t3 = 2 * soft / (root - short);
			const t5 = vdsat * t3 / (root - short);
			vds_eff = vdsat * (1 - t3);
			vds_eff_x = vdsat_x * (1 - t3) + t5 * (root_x - vdsat_x);
			vds_eff_d = t5 * (root_d + 1);
			// BSIM4.5.0 leaves t3 out here (b4v5ld.c: 1.0 - T5), and its slope is not that of its own charge then. The code of BSIM4.6 has it (b4v6ld.c: T4 - T5).
			vds_eff_b = vdsat_b * (1 - t3 - t5) + t5 * root_b;
		}
		if (vds === 0) {
			vds_eff = 0;
			vds_eff_x = 0;
			vds_eff_b = 0;
		}

		// The channel's charge on the gate, on the bulk, and its share at the source.
		const t0 = a_bulk * vds_eff;
		const t2 = 12 * (drive - 0.5 * t0 + 1e-20);
		const t3 = t0 / t2;
		const t5 = a_bulk * (6 * t0 * (4 * drive - t0) / (t2 * t2) - 0.5);
		const on_gate = whole * (drive - t0 * (0.5 - t3));
		const on_gate_x = whole * ((1 - 12 * t3 * t3) * drive_x + t5 * vds_eff_x);
		const on_gate_d = whole * t5 * vds_eff_d + on_gate_x * vgst_d + on_gate / cox * cox_d;
		const on_gate_b = whole * (t5 * vds_eff_b + t5 * vds_eff / a_bulk * a_bulk_b) + on_gate_x * vgst_b + on_gate / cox * cox_b;
		const on_gate_g = on_gate_x * vgst_g + on_gate / cox * cox_g;
		const t7 = 1 - a_bulk;
		const t9 = 12 * t7 * t0 * t0 / (t2 * t2 * a_bulk);
		const t11 = -t7 * t5 / a_bulk;
		const t12 = -(t9 * drive / a_bulk + vds_eff * (0.5 - t0 / t2));
		const on_bulk = whole * t7 * (0.5 * vds_eff - t0 * vds_eff / t2);
		const on_bulk_x = whole * (t9 * drive_x + t11 * vds_eff_x);
		const on_bulk_d = whole * t11 * vds_eff_d + on_bulk_x * vgst_d + on_bulk / cox * cox_d;
		const on_bulk_b = whole * (t11 * vds_eff_b + t12 * a_bulk_b) + on_bulk_x * vgst_b + on_bulk / cox * cox_b;
		const on_bulk_g = on_bulk_x * vgst_g + on_bulk / cox * cox_g;
		const s2 = t2 / 12;
		const s3 = 0.5 * whole / (s2 * s2);
		const at_source = -s3 * (drive * (2 * t0 * t0 / 3 + drive * (drive - 4 * t0 / 3)) - 2 * t0 * t0 * t0 / 15);
		const s5 = -2 * at_source / s2 - s3 * (drive * (3 * drive - 8 * t0 / 3) + 2 * t0 * t0 / 3);
		const s6 = a_bulk * (at_source / s2 + s3 * (4 / 3 * drive * (drive - t0) + 0.4 * t0 * t0));
		const at_source_x = s5 * drive_x + s6 * vds_eff_x;
		const at_source_d = at_source_x * vgst_d + s6 * vds_eff_d + at_source / cox * cox_d;
		const at_source_b = at_source_x * vgst_b + s6 * vds_eff_b + s6 * vds_eff / a_bulk * a_bulk_b + at_source / cox * cox_b;
		const at_source_g = at_source_x * vgst_g + at_source / cox * cox_g;

		// All of it on the four.
		const bulk = on_bulk - (gathered + depleted);
		const bulk_g = on_bulk_g - gathered_g - depleted_g;
		const bulk_d = on_bulk_d - depleted_d;
		const bulk_b = on_bulk_b - gathered_b - depleted_b;
		const total = on_gate + (gathered + depleted - on_bulk);
		const total_g = on_gate_g - bulk_g;
		const total_d = on_gate_d - bulk_d;
		const total_b = on_gate_b - bulk_b;
		const by_bulk = out.vbs_eff_b;
		out.qg = total;
		out.qg_g = total_g;
		out.qg_d = total_d;
		out.qg_b = total_b * by_bulk;
		out.qb = bulk;
		out.qb_g = bulk_g;
		out.qb_d = bulk_d;
		out.qb_b = bulk_b * by_bulk;
		out.qd = -(total + bulk + at_source);
		out.qd_g = -(total_g + bulk_g + at_source_g);
		out.qd_d = -(total_d + bulk_d + at_source_d);
		out.qd_b = -(total_b + bulk_b + at_source_b) * by_bulk;
	}

	/*
		The gate's voltage from the source, or from the drain, less what the polysilicon of the gate takes where it is
		depleted, into out as gate and gate_g.
	*/
	static poly_gate(at, voltage, out) {
		const from = at.vfb + at.phi;
		out.gate = voltage;
		out.gate_g = 1;
		if (!(at.ngate > 1e18 && at.ngate < 1e25 && voltage > from)) return;
		const t1 = 1e6 * Bsim4Model.#gate_charge * Bsim4Model.#silicon * at.ngate / (at.coxe * at.coxe);
		const t8 = voltage - from;
		const t4 = Math.sqrt(1 + 2 * t8 / t1);
		const t2 = 2 * t8 / (t4 + 1);
		const t7 = 1.12 - 0.5 * t2 * t2 / t1 - 0.05;
		const t6 = Math.sqrt(t7 * t7 + 0.224);
		out.gate = voltage - (1.12 - 0.5 * (t7 + t6));
		out.gate_g = 1 - (0.5 - 0.5 / t4) * (1 + t7 / t6);
	}

	/*
		The current that leaks from the drain into the bulk where the gate's field bends the drain's bands (GIDL), and with
		the source in the drain's place GISL. from_gate: the drain's voltage less the gate's, from poly_gate, whose slope is
		gate_g; bulk: the bulk's less the drain's. Its slopes: by the drain, the gate and the bulk.
	*/
	static leak(at, from_gate, gate_g, bulk, out) {
		out.leak = 0;
		out.leak_d = 0;
		out.leak_g = 0;
		out.leak_b = 0;
		const thick = 3 * at.toxe;
		const field = (from_gate - at.egidl) / thick;
		if (at.agidl <= 0 || at.bgidl <= 0 || at.cgidl <= 0 || field <= 0 || bulk > 0) return;
		const share = at.bgidl / field;
		let current = 0;
		let by_field = 0;
		if (share < 100) {
			current = at.agidl * field * Math.exp(-share);
			by_field = current * (1 + share) / field;
		}
		else {
			by_field = at.agidl * 3.720075976e-44;
			current = by_field * field;
		}
		const square = bulk * bulk;
		const cube = -bulk * square;
		const under = at.cgidl + cube;
		const by_bulk = 3 * at.cgidl * square / under / under;
		out.leak = current * (cube / under) * at.fingers;
		out.leak_d = (by_field / thick * (cube / under) + current * by_bulk) * at.fingers;
		out.leak_g = -gate_g * by_field / thick * (cube / under) * at.fingers;
		out.leak_b = -current * by_bulk * at.fingers;
	}

	// A bulk junction's current and slope, with GMIN (DIOMOD 1): the exponential up to IJTHSFWD, and a straight line past it.
	static junction_current(junction, voltage, gmin, out) {
		out.current = gmin * voltage;
		out.conductance = gmin;
		if (junction.saturation <= 0) return;
		const share = voltage / junction.nvt;
		if (share < -Bsim4Model.#exponent) out.current += junction.saturation * (Bsim4Model.#smallest - 1);
		else if (voltage <= junction.limit) {
			const grown = Math.expm1(share);
			out.current += junction.saturation * grown;
			out.conductance += junction.saturation * (1 + grown) / junction.nvt;
		}
		else {
			const slope = junction.at_limit / junction.nvt;
			out.current += junction.at_limit - junction.saturation + slope * (voltage - junction.limit);
			out.conductance += slope;
		}
	}

	// Its charge and capacitance: of its area, of its edge at the field oxide, and of its edge at the gate. Each has all its digits near 0 V too, where the 1 in 1 − (1 − V / PB)^(1 − MJ) would take them.
	static junction_charge(junction, voltage, out) {
		if (voltage < 0) {
			out.charge = 0;
			out.capacitance = 0;
			for (const part of junction.parts) {
				if (part.capacitance <= 0) continue;
				if (part.grading === 0.5) {
					const root = Math.sqrt(1 - voltage / part.potential);
					out.charge += 2 * part.capacitance * voltage / (1 + root);
					out.capacitance += part.capacitance / root;
					continue;
				}
				const grown = Math.expm1((1 - part.grading) * Math.log1p(-voltage / part.potential));
				out.charge -= part.potential * part.capacitance * grown / (1 - part.grading);
				out.capacitance += part.capacitance * (1 + grown) / (1 - voltage / part.potential);
			}
			return;
		}
		let flat = 0;
		let rising = 0;
		for (const part of junction.parts) {
			flat += part.capacitance;
			rising += part.capacitance * part.grading / part.potential;
		}
		out.charge = voltage * (flat + 0.5 * voltage * rising);
		out.capacitance = flat + voltage * rising;
	}

	/*
		The charge between the gate and the drain or the source where they lie over each other, and its slope: fixed and that of
		the lightly doped end, which depletes (CGSL, CKAPPAS).
	*/
	static overlap(at, voltage, fixed, light, out) {
		const soft = Bsim4Model.#soft;
		const t0 = voltage + soft;
		const t1 = Math.sqrt(t0 * t0 + 4 * soft);
		const t2 = 0.5 * (t0 - t1);
		const t4 = Math.sqrt(1 - 4 * t2 / at.ckappa);
		out.capacitance = fixed + light - light * (1 - 1 / t4) * (0.5 - 0.5 * t0 / t1);
		out.charge = (fixed + light) * voltage - light * (t2 + 0.5 * at.ckappa * (t4 - 1));
	}

	/*
		The channel's flicker noise at one bias (b4v5noi.c, FNOIMOD 1), in A²/Hz at 1 Hz; it falls with the frequency to the
		power EF. Carriers that traps in the oxide take and give back, by the density of the traps (NOIA, NOIB, NOIC): in strong
		inversion along the channel and past where it is pinched off, and below the threshold; the smaller of the two leads.
	*/
	static flicker(at, out, vds, current) {
		const charge = Bsim4Model.#gate_charge;
		const heat = Physics.boltzmann * at.kelvin;
		const square = at.leff_noise * at.leff_noise;
		let pinched = 0;
		if (at.em > 0) pinched = Math.max(0, at.litl * Math.log(Math.max(1e-38, ((vds - out.vds_eff) / at.litl + at.em) / (2 * at.vsat / out.mu_eff))));
		const at_source = at.coxe * out.vgst_eff / charge;
		const at_drain = at_source * (1 - out.a_bulk / (out.vgst_eff + 2 * at.vt) * out.vds_eff);
		const traps = at.noia * Math.log(Math.max(1e-38, (at_source + out.n_star) / (at_drain + out.n_star))) + at.noib * (at_source - at_drain) + at.noic * 0.5 * (at_source * at_source - at_drain * at_drain);
		const along = charge * charge * heat * current * out.mu_eff / (1e10 * out.a_bulk_level * at.coxe * square) * traps;
		const past = heat * current * current / (1e10 * square * at.weff * at.fingers) * pinched * (at.noia + at.noib * at_drain + at.noic * at_drain * at_drain) / ((at_drain + out.n_star) * (at_drain + out.n_star));
		const strong = along + past;
		const weak = at.noia * heat / (at.weff * at.fingers * at.leff * 1e10 * out.n_star * out.n_star) * current * current;
		return strong + weak > 0 ? strong * weak / (strong + weak) : 0;
	}


	/////////// Helpers

	// A body resistance as a conductance.
	static #branch(card, resistance) {
		return resistance < 1e-3 ? 1e3 : card.gbmin + 1 / resistance;
	}

	// How far the ends of a channel reach into its middle: e^x / ((e^x - 1)² + a trace).
	static #decay(exponent) {
		if (exponent >= Bsim4Model.#exponent) return 1 / (Bsim4Model.#largest - 2);
		const value = Math.exp(exponent);
		const less = value - 1;
		return value / (less * less + 2 * value * Bsim4Model.#smallest);
	}

	// One bulk junction at its temperature: area in m², side the length of its edge at the field oxide and gate_side at the gate, in m.
	static #junction(card, area, side, gate_side, kelvin, nominal, gap, gap0, vt, vt0) {
		const warmer = kelvin - nominal;
		const nvt = vt * card.njs;
		const grown = kelvin === nominal ? 1 : Math.exp((gap0 / vt0 - gap / vt + card.xtis * Math.log(kelvin / nominal)) / card.njs);
		const saturation = area <= 0 && side <= 0 ? 1e-14 : area * Math.max(0, card.jss * grown) + side * Math.max(0, card.jsws * grown) + gate_side * Math.max(0, card.jswgs * grown);
		const limit = nvt * Math.log(1 + card.ijthsfwd / saturation);
		return {
			nvt: nvt,
			saturation: saturation,
			limit: limit,
			at_limit: saturation * Math.exp(limit / nvt),
			parts: [
				{ capacitance: card.cjs * Math.max(0, 1 + card.tcj * warmer) * area, potential: Math.max(0.01, card.pbs - card.tpb * warmer), grading: card.mjs },
				{ capacitance: card.cjsws * Math.max(0, 1 + card.tcjsw * warmer) * side, potential: Math.max(0.01, card.pbsws - card.tpbsw * warmer), grading: card.mjsws },
				{ capacitance: card.cjswgs * Math.max(0, 1 + card.tcjswg * warmer) * gate_side, potential: Math.max(0.01, card.pbswgs - card.tpbswg * warmer), grading: card.mjswgs }
			]
		};
	}
}
