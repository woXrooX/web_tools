/*
	circuit_simulator: noise on the page's side (roadmap step 8.4), without the DOM, as one of the analyses that Analyses.js offers; the engine's side is
	Noise.js, which has the laws, their sources and what is left out.

	A setup is the document's sweep (Circuit.js, "sweep"): { analysis: "noise", input, refer, frequency: { from, to, points, scale } }. input: the id of the source that the signal comes in by, or its
	path inside an instance of a block, or null for none. refer: where the noise that is drawn is counted, "output", at each probe, or "input": what the input would have to bring for the same at the probe
	if the circuit had none, the probe's over the gain at each frequency, so it compares with the signal itself. frequency: as in a frequency response (Responses.js).

	What is drawn: each probe is a curve, the root of its noise's spectral density, in V/√Hz or A/√Hz: in a band of Δf the noise is that times √Δf, RMS, where it does not change over the band.
	What is told (facts): the noise of the whole range together, RMS, and how much of its power each part makes, the largest first. Powers add up, voltages do not: a source with 1 % of the power has by itself 10 % of
	the voltage. A part's shares are told by where in it they come from (Q1's base resistance), those of one that is made of several devices, as a chip, by their cause.
*/
class Densities {
	/////////////////////////// Static

	/////////// Variables

	static label = "Noise";

	static about = "How much the circuit's own parts disturb what each probe reads, as SPICE's .noise: the heat of every resistance (thermal noise, 4kTR), the grains of the current across every junction (shot noise, 2qI), and 1/f noise where a part's model has it. Each is a small signal of its own around the DC operating point, so their powers add up. Each probe is a curve: its noise in each √Hz of bandwidth, over the frequency. Beside the plot is what the whole range has together, RMS, and which parts make the most of it.";

	// What a new setup starts with, in Hz.
	static range = { from: 10, to: 1e6, points: 50, scale: "decade" };

	// Where the noise is counted: value and label.
	static #places = [["output", "Each probe"], ["input", "The input"]];

	static #referred = "At the input: what noise the input would have to bring for the same at the probe, if the circuit had none. It is the probe's over the gain at each frequency, so it compares with the signal itself.";

	/*
		What measure gives, as Responses.measures. A unit that is none of Units' is one that each trace has for it (plan): its density's, the input's, and that of its density at the input.
	*/
	static measures = [
		{ key: "total", label: "Over the range", unit: "trace", info: "The noise of the whole range together, RMS: the root of the density's square added up from the first frequency to the last, as a meter reads that lets just these frequencies through." },
		{ key: "input_total", label: "Over the range, at the input", unit: "input", info: "The noise of the whole range together, RMS, counted at the input: the probe's over the gain at each frequency, added up. A signal of that size is as strong as the noise." },
		{ key: "density_at", label: "Density at", unit: "density", at: true, info: "The noise in each √Hz at one frequency, solved exactly there." },
		{ key: "input_density_at", label: "Density at the input at", unit: "input_density", at: true, info: "The noise in each √Hz at one frequency, counted at the input: the probe's over the gain there." }
	];

	// How many parts' shares are told beside the plot, each of at least so much of the power, and how many at a point of it.
	static #told = 8;
	static #least_share = 0.001;
	static #told_at = 3;

	// The kinds of elements that stand for more than a device: a part that has one is a model of a chip, not the chip.
	static #modeled = ["controlled", "behavioral", "logic_input", "logic_output", "driver_input", "half_bridge", "timing"];

	// The kinds whose models have a KF for their flicker noise. A transistor inside a chip has its own by BSIM4 (Bsim4.js).
	static #flickering = ["diode", "bjt", "mosfet"];


	/////////// APIs

	// The sources that the signal can come in by, as Responses.inputs has them: a voltage's or a current's, not a supply that regulates one of the two.
	static inputs(compiled) {
		const inputs = [];
		for (const input of Responses.inputs(compiled))
			if (Responses.source_of(compiled, input.part).kind === "source") inputs.push(input);
		return inputs;
	}

	// A new setup: with the first source that is a signal's, or with no input.
	static initial(document, compiled) {
		let input = null;
		for (const { part } of this.inputs(compiled)) {
			if (!Responses.signals.includes(compiled.whole.simulated.get(part).type)) continue;
			input = part;
			break;
		}
		return { analysis: "noise", input: input, refer: "output", frequency: Object.assign({}, this.range), outer: null };
	}

	// A setup's own fields as a file gives them, or null where one of them is none (Analyses.kept).
	static kept({ input = null, refer = "output", frequency }) {
		const range = Responses.kept_range(frequency);
		let known = false;
		for (const [value] of this.#places) known = known || value === refer;
		if (!range || !known || (input !== null && typeof input !== "string")) return null;
		return { analysis: "noise", input: input, refer: refer, frequency: range, outer: null };
	}

	static fields(document, compiled, setup) {
		const options = [['', "None: at the probes only"]];
		let known = setup.input === null;
		for (const { part, label } of this.inputs(compiled)) {
			options.push([part, label]);
			known = known || part === setup.input;
		}
		if (!known) options.push([setup.input, setup.input + " (not a source in the circuit)"]);
		const fields = [{ type: "select", key: "input", label: "Input", options: options, value: setup.input || '', structure: true, info: "The source that the signal comes in by, so that the noise can be counted there too. It changes nothing at the probes.", set: (value) => {
			setup.input = value || null;
			if (!value) setup.refer = "output";
		} }];
		if (setup.input !== null) fields.push({ type: "select", key: "refer", label: "Noise at", options: this.#places, value: setup.refer, info: this.#referred, set: (value) => {
			setup.refer = value;
		} });
		return fields.concat(Responses.range_fields(setup.frequency));
	}

	static steppable(document, compiled) {
		return Curves.variables(document, compiled, true);
	}

	static across() {
		return "hertz";
	}

	static middle(setup) {
		return Responses.middle(setup);
	}

	/*
		The plan of a setup (Noise.js) and what its plot shows: { job, plan, view }, or { problem }. at: another frequency that is solved too, or null.
		view: { x, traces, title, notes, input, refer }.
	*/
	static plan(document, compiled, setup, at = null) {
		const { frequency, input, refer } = setup;
		const problem = SmallSignal.problem(frequency.from, frequency.to, frequency.points, frequency.scale);
		if (problem) return { problem: problem };
		const source = input === null ? null : Responses.source_of(compiled, input);
		if (input !== null && (!source || source.kind !== "source")) return { problem: input + " is no source in the circuit: pick another input, or none." };
		if (refer === "input" && !source) return { problem: "Pick the input that the noise is counted at." };
		const { probes, traces, notes, problem: unread } = Analyses.probes(document, compiled);
		if (unread) return { problem: unread };
		const { elements } = compiled.netlist;
		for (const [index, { terms }] of probes.entries())
			if (!SmallSignal.linear(elements, terms)) notes.push(traces[index].label + " has no noise here: only voltages, currents, speeds and temperatures follow a small signal.");
		const frequencies = SmallSignal.frequencies(frequency.from, frequency.to, frequency.points, frequency.scale);
		if (at !== null) Analyses.place(frequencies, at);
		const driven = source ? source.type === "current" ? "ampere" : "volt" : null;
		for (const trace of traces) {
			const unit = refer === "input" ? driven : trace.unit;
			// Densities are read against each other, so those in one unit share a scale.
			Object.assign(trace, { reads: trace.unit, unit: unit, unit_text: Units.symbols[Units.density(unit)], scale: unit, log: true, units: { density: Units.density(trace.unit), input: driven, input_density: driven && Units.density(driven) } });
		}
		return {
			job: "noise",
			plan: { netlist: structuredClone(compiled.netlist), options: Object.assign({}, document.settings.options), input: source ? { element: elements.indexOf(source) } : null, frequencies: frequencies, probes: probes, owners: this.#owners(compiled) },
			view: { x: { label: "Frequency", unit: "hertz", log: frequency.scale !== "linear", gap: Responses.gap(frequency), probe: null }, traces: traces, title: refer === "input" ? "Noise at the input, in each √Hz" : "Noise in each √Hz", notes: notes.concat(this.#limits(compiled)), input: input, refer: refer }
		};
	}

	static curve({ refer }, { frequencies, outputs }) {
		const ys = [];
		for (const output of outputs) {
			const sizes = [];
			for (let point = 0; point < frequencies.length; point++) {
				const size = this.#size(output, point, refer);
				sizes.push(size > 0 ? size : NaN);
			}
			ys.push(sizes);
		}
		return { x: Array.from(frequencies), ys: ys };
	}

	// What a point of the curves reads, a line each: the frequency, then each probe's noise there, at the input too, and what makes the most of it.
	static read(view, { outputs }, curve, index) {
		const lines = ["Frequency " + Units.readout(curve.x[index], "hertz", Units.digits(curve.x[index], view.x.gap, 5))];
		for (const [place, { label, units }] of view.traces.entries()) {
			const output = outputs[place];
			const size = this.#size(output, index, "output");
			if (!Number.isFinite(size)) {
				lines.push(label + " not solved");
				continue;
			}
			const parts = [];
			for (const part of output.parts)
				if (part.density && part.density[index] > 0) parts.push({ name: this.#name(part), share: part.density[index] / output.density[index] });
			parts.sort((a, b) => b.share - a.share);
			const shares = [];
			for (const { name, share } of parts.slice(0, this.#told_at)) shares.push(name + ' ' + Units.readout(100 * share, "percent", 3));
			lines.push(label + ' ' + Units.readout(size, units.density, 4) + (view.input === null ? '' : ", at the input " + Units.readout(this.#size(output, index, "input"), units.input_density, 4)) + (shares.length ? ": " + shares.join(", ") : ''));
		}
		return lines;
	}

	// The noise of the range of a trace, at the input too, and each part's share of it.
	static facts(view, result, trace) {
		const { total, input_total, parts } = result.outputs[trace];
		const { reads, units } = view.traces[trace];
		const facts = [];
		if (!Number.isFinite(total)) return facts;
		if (!total) return [{ key: "total", label: "Over the range", text: "none", info: "Nothing that makes noise reaches it: an ideal source holds it, or nothing moves there.", x: null }];
		const info = (key) => {
			for (const measure of this.measures)
				if (measure.key === key) return measure.info;
			return null;
		};
		facts.push({ key: "total", label: "Over the range", text: Units.readout(Math.sqrt(total), reads, 4) + " RMS", info: info("total"), x: null });
		if (view.input !== null) facts.push({ key: "input_total", label: "At the input", text: input_total > 0 ? Units.readout(Math.sqrt(input_total), units.input, 4) + " RMS" : "no signal comes through", info: info("input_total"), x: null });
		const share = (label, amount) => facts.push({ key: "share", label: label, text: Units.readout(100 * amount / total, "percent", 3), info: "Its share of the noise's power over the range, at the probe. Powers add up, voltages do not: a source with 1 % of the power has by itself 10 % of the voltage.", x: null });
		let rest = 0;
		let others = 0;
		for (const [place, part] of parts.entries()) {
			if (place < this.#told && part.total >= this.#least_share * total) share(this.#name(part), part.total);
			else {
				rest += part.total;
				others++;
			}
		}
		if (others) share(others > 1 ? "The other " + others : this.#name(parts[parts.length - 1]), rest);
		return facts;
	}

	// One number of a trace's noise (measures), NaN where it has none.
	static measure(view, { frequencies, outputs }, trace, key, at = null) {
		const output = outputs[trace];
		if (key === "total") return Math.sqrt(output.total);
		if (key === "input_total") return view.input !== null && output.input_total > 0 ? Math.sqrt(output.input_total) : NaN;
		const point = frequencies.indexOf(at);
		if (point < 0 || (key === "input_density_at" && view.input === null)) return NaN;
		return this.#size(output, point, key === "input_density_at" ? "input" : "output");
	}

	// A step whose one number is known keeps its totals.
	static strip(result) {
		const outputs = [];
		for (const { total, input_total } of result.outputs) outputs.push({ total: total, input_total: input_total });
		return Object.assign({}, result, { frequencies: [], outputs: outputs });
	}

	// The table of a result (Analyses.csv): for each frequency every probe's noise, at the input too, and what each of the largest parts of it makes by itself; those of the first step where there are several (rows' first).
	static header({ traces, input }, { outputs }) {
		const names = ["Frequency (Hz)"];
		for (const [place, { label, units }] of traces.entries()) {
			names.push(Analyses.named(label, units.density));
			if (input !== null) names.push(Analyses.named(label + " at the input", units.input_density));
			for (const part of outputs[place].parts)
				if (part.density) names.push(Analyses.named(label + ": " + this.#name(part), units.density));
		}
		return names;
	}

	static rows({ input }, { outputs }, curve, first) {
		// Where this step has the parts that the first one's columns are of.
		const columns = [];
		for (const [place, output] of outputs.entries()) {
			const found = new Map();
			for (const part of output.parts) found.set(this.#name(part), part.density);
			const densities = [];
			for (const part of first.outputs[place].parts)
				if (part.density) densities.push(found.get(this.#name(part)) || null);
			columns.push(densities);
		}
		const rows = [];
		for (let point = 0; point < curve.x.length; point++) {
			const row = [curve.x[point]];
			for (const [place, output] of outputs.entries()) {
				row.push(this.#size(output, point, "output"));
				if (input !== null) row.push(this.#size(output, point, "input"));
				for (const density of columns[place]) row.push(density ? Math.sqrt(density[point]) : NaN);
			}
			rows.push(row);
		}
		return rows;
	}

	static status(view, [{ result }]) {
		if (result.failure) return { text: "The circuit has no operating point to start from: " + result.failure.message, problem: true };
		return { text: result.stats.points + " frequencies in " + Units.format(result.stats.ms / 1000, "second", 2) + ". " + this.told(view, result), problem: false };
	}

	// How many sources there are, and where the noise that is drawn is counted.
	static told({ input, refer }, { sources, gap }) {
		if (!sources) return "Nothing in the circuit makes noise: no resistance and no junction carries any.";
		const count = sources === 1 ? "One source of noise" : sources + " sources of noise, their powers added up";
		return count + (refer === "input" ? ", counted at " + input + ": what it would have to bring for the same at each probe if the circuit had none." : '.') + (gap === null ? '' : " At " + Units.format(gap, "hertz", 6) + " the equations have no solution, as in a resonance without any resistance.");
	}


	/////////// Helpers

	// The root of a density at a point: at the probe, or at the input. NaN where it was not solved, or where nothing comes through from the input.
	static #size({ density, gain }, point, refer) {
		const square = refer === "input" ? density[point] / gain[point] : density[point];
		return Number.isFinite(square) ? Math.sqrt(square) : NaN;
	}

	// What a part of the noise is called: "Q1, base resistance", or by its cause alone.
	static #name({ owner, cause, place }) {
		return owner + ", " + (place || Noise.causes[cause]);
	}

	// Whether an element of the netlist has noise of its own: a source only with a resistance.
	static #noisy({ kind, resistance }) {
		return Engine.noisy(kind) && (kind !== "source" || resistance > 0);
	}

	// The part that each element of the netlist belongs to, as Noise.js takes it.
	static #owners(compiled) {
		const places = new Map();
		const owners = [];
		for (const [index, element] of compiled.netlist.elements.entries()) {
			places.set(element, index);
			owners.push({ name: element.id, whole: false });
		}
		for (const [part, elements] of compiled.whole.part_elements) {
			let devices = 0;
			for (const element of elements) devices += this.#noisy(element) ? 1 : 0;
			for (const element of elements)
				if (places.has(element)) owners[places.get(element)] = { name: part, whole: devices > 1 };
		}
		return owners;
	}

	// What the noise here leaves out of the circuit's parts, in words.
	static #limits(compiled) {
		const [built, silent, steady] = [[], [], []];
		for (const { id } of compiled.whole.parts) {
			let [modeled, noisy, flickers, flat] = [false, false, false, false];
			for (const element of compiled.whole.part_elements.get(id) || []) {
				const { kind, model } = element;
				modeled = modeled || this.#modeled.includes(kind);
				noisy = noisy || this.#noisy(element);
				if (!this.#flickering.includes(kind)) continue;
				if (model.kf > 0) flickers = true;
				else flat = true;
			}
			if (modeled) (noisy ? built : silent).push(id);
			else if (flat && !flickers) steady.push(id);
		}
		const notes = [];
		if (built.length) notes.push("The noise of " + this.#list(built) + " is that of the resistors and junctions in " + (built.length > 1 ? "their models: the chips' own is in their datasheets." : "its model: the chip's own is in its datasheet."));
		if (silent.length) notes.push(this.#list(silent) + (silent.length > 1 ? " add" : " adds") + " none here: " + (silent.length > 1 ? "their models have" : "its model has") + " no noise.");
		if (steady.length) notes.push(this.#list(steady) + (steady.length > 1 ? " have" : " has") + " no 1/f noise here, as " + (steady.length > 1 ? "their models give" : "its model gives") + " no KF: at low frequencies a real one has more.");
		return notes;
	}

	// Names in a sentence, the first few of many.
	static #list(names) {
		const most = 4;
		if (names.length === 1) return names[0];
		if (names.length > most) return names.slice(0, most).join(", ") + " and " + (names.length - most) + " more";
		return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
	}
}
