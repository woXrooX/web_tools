/*
	circuit_simulator: noise (roadmap step 8.4), without the DOM, so the same code runs in the worker, on the page and in Node: how much a circuit's own parts disturb
	what a probe reads, at every frequency of a range, as SPICE's .noise finds it.

	The sources of noise, as currents with a spectral density S, in A²/Hz, one-sided: over a band Δf its mean square is S Δf. Each device gives its own (noise, Devices.js):
	- thermal, a resistance R at a temperature T: S = 4 k T / R, the same at every frequency (J. B. Johnson, Thermal agitation of electricity in conductors, Physical Review 32, 1928;
	H. Nyquist, Thermal agitation of electric charge in conductors, in the same volume). It is so up to where h f nears k T, 6 THz at 27 °C.
	- shot, a current I across a junction: S = 2 q |I| (W. Schottky, Über spontane Stromschwankungen in verschiedenen Elektrizitätsleitern, Annalen der Physik 362(23), 1918).
	SPICE takes the current that flows on balance, so a junction at 0 V has none, where the two currents that cancel there, I_S each way, make 4 q I_S.
	- flicker, 1 / f, of a junction's current or a channel's, by two numbers of its model, KF and AF: S = KF |I|^AF / f; a MOSFET's formula follows NLEV (Mosfet in Devices.js). Most vendors'
	models give no KF, and then there is none.
	They are independent of each other, so their mean squares add up, and none is large enough to move the operating point: each is a small signal (SmallSignal.js) of its own. Between the pins of a part that warms up from its own power, such a current takes power in too,
	and so moves the chip's temperature (Heat.warms).
	Not modeled: noise that is made where nothing here has a resistance or a junction. An ideal source or op-amp, a controlled or behavioral source, a logic chip, a motor driver
	and a motor's friction add none. A macromodel's noise is that of the resistors and junctions it is built from, which is not the chip's.

	To the probe. For each frequency one solve of the adjoint equations gives how large what the probe reads is for a current between any two nodes, squared: times S, and added up over the sources, that is the density at the
	output, in V²/Hz or A²/Hz. Over the squared gain from the input to the probe it is the density at the input: what noise would have to come in with the signal to make the same at the output of a circuit without any.
	In all, over the range: the integral of the density, for each source by itself, along a power of the frequency between two points, a straight line on two logarithmic axes, as ngspice-47's ninteg.c does: exact
	for white and for flicker noise as they are, and near a corner off by about a twelfth of the square of ln(f₂ / f₁), 2 in 10,000 with 50 points in a decade.

	A plan is SmallSignal's, with input null for none, and owners: for each element of the netlist { name, whole }: the name that its noise is told under, and whether all of one cause is told as one (a chip's inner parts)
	or each place in the device by itself; and told, how many parts have a density at every frequency (Noise.told where left out). The answer: { frequencies, driven, outputs, sources, failure, gap, stats }.
	outputs, one per probe: { density, gain, total, input_total, parts }: density, at the output, and gain, squared, from the input, for each frequency (Float64Array); total and input_total, over the range, in V² or A²;
	parts: [{ owner, cause, place, density, total, input_total }], the same for each owner's noise of each cause and place ('' for all of them, or the only one), the largest first; those past told have a density of null.
	sources: how many there are.
	A probe without a small signal has NaN for all. driven, failure and gap: as SmallSignal's.
*/
class Noise {
	/////////////////////////// Static

	/////////// Variables

	// The names of the causes, as the interface has them.
	static causes = { thermal: "thermal", shot: "shot", flicker: "flicker" };

	// How many parts' densities an answer has at every frequency: the largest over the range. The others have only their totals.
	static told = 24;


	/////////// APIs

	// 4 k T times a conductance, in A²/Hz, or times a resistance, in V²/Hz.
	static thermal(kelvin, amount) {
		return 4 * Physics.boltzmann * kelvin * amount;
	}

	// 2 q times a current's size, in A²/Hz.
	static shot(current) {
		return 2 * Physics.elementary_charge * Math.abs(current);
	}

	// KF times a current's size to the power AF, in A²/Hz at 1 Hz.
	static flicker({ kf, af }, current) {
		return kf ? kf * Math.pow(Math.abs(current), af) : 0;
	}

	// The integral of a density from one frequency to another, along the power of the frequency that goes through both of its values (see the header).
	static between(first, last, from, to) {
		if (!(first > 0 && last > 0)) return (first + last) / 2 * (to - from);
		const turns = Math.log(to / from);
		const power = Math.log(last / first) / turns + 1;
		return Math.abs(power) < 1e-10 ? last * to * turns : (last * to - first * from) / power;
	}

	static run(plan) {
		const started = performance.now();
		const { frequencies } = plan;
		const signal = new SmallSignal(plan, true);
		const sources = signal.failure ? [] : this.#sources(signal.engine, plan.owners);
		const outputs = [];
		for (let probe = 0; probe < plan.probes.length; probe++) outputs.push({ density: new Float64Array(frequencies.length).fill(NaN), gain: new Float64Array(frequencies.length).fill(NaN), total: 0, input_total: 0, groups: this.#groups(sources, frequencies.length), last: null });
		let any = false;
		for (let probe = 0; probe < plan.probes.length; probe++) any = any || signal.follows(probe);
		let gap = null;
		for (let point = 0; point < frequencies.length && !signal.failure; point++) {
			let solved = false;
			for (const [probe, output] of outputs.entries()) {
				if (!signal.solve_adjoint(probe, frequencies[point], solved)) {
					output.last = null;
					continue;
				}
				solved = true;
				this.#add(output, signal, sources, frequencies, point);
			}
			if (any && !solved && gap === null) gap = frequencies[point];
		}
		for (const [probe, output] of outputs.entries()) outputs[probe] = this.#answer(output, signal.follows(probe), plan.told === undefined ? this.told : plan.told);
		return { frequencies: frequencies, driven: signal.driven, outputs: outputs, sources: sources.length, failure: signal.failure, gap: gap, stats: { points: frequencies.length, iterations: signal.engine.stats.iterations, ms: performance.now() - started } };
	}


	/////////// Helpers

	// Every source of every device that is not 0, with the name and the place it is told under.
	static #sources(engine, owners) {
		const sources = [];
		// Whose heat an element is part of, by its place.
		const heats = new Map();
		for (const device of engine.devices)
			for (const index of device instanceof Heat ? device.elements : []) heats.set(index, device);
		for (const [index, device] of engine.devices.entries()) {
			if (!device.noise) continue;
			for (const source of device.noise(engine))
				if (source.density > 0) sources.push(Object.assign(source, { owner: owners[index].name, place: owners[index].whole ? '' : source.place, warms: heats.has(index) ? heats.get(index).warms(source.from, source.to) : null }));
		}
		return sources;
	}

	// An empty sum for each owner, cause and place, and for each source which one it is in: { sums, of }.
	static #groups(sources, count) {
		const sums = [];
		const places = new Map();
		const of = [];
		for (const { owner, cause, place } of sources) {
			const key = [cause, place, owner].join(' ');
			if (!places.has(key)) {
				places.set(key, sums.length);
				sums.push({ owner: owner, cause: cause, place: place, density: new Float64Array(count), total: 0, input_total: 0 });
			}
			of.push(places.get(key));
		}
		return { sums: sums, of: of };
	}

	// One frequency's densities at a probe, whose adjoint is solved, and their integrals from the last frequency to it.
	static #add(output, signal, sources, frequencies, point) {
		const frequency = frequencies[point];
		const before = point ? frequencies[point - 1] : 0;
		const gain = signal.driven_gain;
		const { sums, of } = output.groups;
		const now = new Float64Array(sources.length);
		let density = 0;
		for (const [index, { from, to, warms, density: made, power }] of sources.entries()) {
			const value = signal.gain(from, to, warms) * (power ? made / Math.pow(frequency, power) : made);
			const sum = sums[of[index]];
			now[index] = value;
			density += value;
			sum.density[point] += value;
			if (!output.last) continue;
			const area = this.between(output.last.densities[index], value, before, frequency);
			sum.total += area;
			output.total += area;
			if (!(gain > 0)) continue;
			const input_area = this.between(output.last.densities[index] / output.last.gain, value / gain, before, frequency);
			sum.input_total += input_area;
			output.input_total += input_area;
		}
		output.density[point] = density;
		output.gain[point] = gain;
		output.last = { densities: now, gain: gain };
	}

	// An output as the answer has it (see the header). read: whether the probe has a small signal at all.
	static #answer({ density, gain, total, input_total, groups }, read, told) {
		const parts = groups.sums.sort((a, b) => b.total - a.total);
		for (let place = told; place < parts.length; place++) parts[place].density = null;
		return { density: density, gain: gain, total: read ? total : NaN, input_total: read ? input_total : NaN, parts: read ? parts : [] };
	}
}
