/*
	circuit_simulator: small signals (roadmap step 8.1), without the DOM, so the same code runs in the worker, on the page
	and in Node: how a circuit answers a sine so small that every device is straight around the operating point, at every
	frequency of a range, as SPICE's .ac finds it.

	The equations. Around the operating point every unknown is its DC value plus the real part of X e^(st), with s = jω,
	and what is left of the circuit's equations is (G + s C + D / s) X = B (L. W. Nagel, SPICE2, ERL M520, 1975).
	Engine.small_signal gives G, C and D, made of the devices' own tangents. A transmission line (roadmap step 8.6) adds e^(−s delay) times what leaves its other end, and a part that warms up (Heat.js) what its stages make of its power. B is the one source that is driven, with 1 V
	or 1 A at a phase of 0°, every other source at 0: so what a probe reads is the transfer function from that source to it.
	The solve. n complex equations are solved as 2 n real ones, [Re −Im; Im Re] times the real parts and then the
	imaginary parts (D. Day, M. A. Heroux, Solving complex-valued linear systems via equivalent real formulations, SIAM
	Journal on Scientific Computing 23(2), 2001), by the sparse LU of Sparse.js, with its refinement.

	A plan is plain data, made on the page and sent to the worker: { netlist, options, input, frequencies, probes }.
	netlist and options: what the engine is built with (Engine). input: { element }, the index of the source that is driven:
	a voltage or current source, or a supply, whose voltage is driven while it holds its voltage and its current while it
	holds its current. A voltage source with a resistance is driven behind it. frequencies: in Hz, each more than 0, rising.
	probes: [{ id, terms }], what each reads (Circuit.probe_terms). A term reads a node's voltage, the current into an
	element's terminal, a rotor's speed or a chip's temperature; anything else of an element, its power among them, is no
	straight line of the signal, so such a probe reads nothing (NaN; linear).

	The adjoint (roadmap step 8.4, Noise.js): with adjoint, the constructor readies the transposed equations instead, and solve_adjoint puts what
	a probe reads on their right-hand side. If A x = b and the probe reads g x, then g x = y b with y solving A^T y = g: so one solve gives what the probe
	reads of a 1 on the right-hand side of any one equation, for each of them, where a solve for each would give one at a time (R. Rohrer, L. Nagel, R. Meyer, L. Weber,
	Computationally efficient electronic-circuit noise calculations, IEEE Journal of Solid-State Circuits 6(4), 1971, which SPICE's .noise follows).

	run(plan) answers with { frequencies, driven, responses, failure, gap, stats }. responses, one per probe: { real, imaginary,
	marks }, two Float64Arrays, and marks, null or what was found by solving again between the points (#marks): { largest,
	open, half_power, unity }, points { frequency, real, imaginary }. largest: where the response's size is largest, in the
	range or at DC (frequency 0), which no logarithmic axis reaches: so a low-pass's level is that at DC. open: whether it is
	an end of the range beyond which the response is larger still; then the range holds no level to count from. half_power:
	every place where it passes 1 / √2 of the largest, half the power, −3.01 dB. unity: where it passes 1, 0 dB.
	frequencies: the plan's, and among them every mark's inside the range, each solved for every probe as the others are.
	driven: what the input drives, "voltage" or "current", or null for a supply that regulates neither, which passes no signal on.
	failure: null, or { message, unknown }, where the operating point has no solution. gap: null, or the first frequency at
	which the equations have none, as a resonance without any resistance has at its own; it reads NaN there.

	frequencies(from, to, points, scale): the frequencies of a range: points in each "decade" or "octave", with to as the
	last, or so many in all, equally spaced ("linear").
*/
class SmallSignal {
	/////////////////////////// Static

	/////////// Variables

	// The most frequencies in a range: what one answer sends and draws.
	static limit = 20000;

	// The element kinds whose second measurement (measure, Devices.js) is a current, into their second terminal: a base's, a gate's, a supply's.
	static #seconds = ["bjt", "mosfet", "bsim4", "logic_input", "logic_output", "driver_input", "half_bridge"];

	// How closely the frequency of a mark is found, as a part of itself.
	static #resolution = 1e-12;

	// How much larger a response may be an octave past an end of the range before that end counts as a slope and no level: 1 %, 0.09 dB.
	static #openness = 1.01;


	/////////// APIs

	static frequencies(from, to, points, scale) {
		if (scale === "linear") return Sweep.steps(from, to, points, "linear");
		const base = scale === "octave" ? 2 : 10;
		const count = points * Math.log(to / from) / Math.log(base);
		const values = [];
		for (let index = 0; index < count - 1e-9; index++) values.push(from * Math.pow(base, index / points));
		values.push(to);
		return values;
	}

	// Why a range has no such frequencies, or null.
	static problem(from, to, points, scale) {
		if (!Number.isFinite(from) || !Number.isFinite(to)) return "From and to must be numbers.";
		if (!(from > 0)) return "A frequency must be more than 0 Hz: for DC itself there is the DC sweep.";
		if (!(to > from)) return "To must be a higher frequency than from.";
		if (!Number.isInteger(points) || points < 1 || (scale === "linear" && points < 2)) return "It needs " + (scale === "linear" ? "2 points or more." : "1 point or more in each " + scale + '.');
		const count = scale === "linear" ? points : points * Math.log(to / from) / Math.log(scale === "octave" ? 2 : 10) + 1;
		if (count > this.limit) return "At most " + this.limit + " frequencies: this asks for " + Math.ceil(count) + '.';
		return null;
	}

	// Whether a probe's terms have a small signal at all (see the header). elements: the netlist's.
	static linear(elements, terms) {
		for (const term of terms) {
			if (term.node !== undefined || term.sign === 0) continue;
			const { kind } = elements[term.element];
			if (kind === "rotor" || kind === "heat" ? term.quantity !== "second" : this.terminal(kind, term.quantity) < 0) return false;
		}
		return true;
	}

	// The terminal into which a measured quantity of an element is the current, or -1 for one that is no current. Of a Body (Bsim4.js) it is one of its transistor's.
	static terminal(kind, quantity) {
		if (kind === "body") return quantity === "current" ? 3 : -1;
		if (Topology.apart.includes(kind)) return -1;
		if (quantity === "current") return 0;
		if (quantity === "second" && kind === "line") return 2;
		return quantity === "second" && this.#seconds.includes(kind) ? 1 : -1;
	}

	static run(plan) {
		const started = performance.now();
		const { frequencies } = plan;
		const signal = new SmallSignal(plan);
		const answer = { frequencies: frequencies, driven: signal.driven, responses: signal.#sweep(frequencies), failure: signal.failure, gap: null, stats: { points: frequencies.length, iterations: signal.engine.stats.iterations, ms: 0 } };
		const marks = [];
		const more = new Set();
		for (const [index, response] of answer.responses.entries()) {
			const found = signal.failure ? null : signal.#marks(index, frequencies, response);
			marks.push(found);
			for (const { frequency } of found ? [found.largest].concat(found.half_power, found.unity) : [])
				if (frequency > frequencies[0] && frequency < frequencies[frequencies.length - 1]) more.add(frequency);
		}
		for (const frequency of frequencies) more.delete(frequency);
		if (more.size) this.#merge(answer, Array.from(more), signal);
		for (const [index, response] of answer.responses.entries()) response.marks = marks[index];
		answer.gap = signal.gap;
		answer.stats.ms = performance.now() - started;
		return answer;
	}


	/////////// Helpers

	// Puts more frequencies, with every probe's response at each, among those of an answer, all of them rising.
	static #merge(answer, more, signal) {
		more.sort((a, b) => a - b);
		const added = signal.#sweep(more);
		const { frequencies, responses } = answer;
		const merged = [];
		const joined = [];
		for (let index = 0; index < responses.length; index++) joined.push({ real: new Float64Array(frequencies.length + more.length), imaginary: new Float64Array(frequencies.length + more.length) });
		let old = 0;
		let next = 0;
		while (old < frequencies.length || next < more.length) {
			const taken = next >= more.length || frequencies[old] < more[next];
			const source = taken ? responses : added;
			const place = taken ? old++ : next++;
			for (const [index, response] of joined.entries()) {
				response.real[merged.length] = source[index].real[place];
				response.imaginary[merged.length] = source[index].imaginary[place];
			}
			merged.push(taken ? frequencies[place] : more[place]);
		}
		answer.frequencies = merged;
		answer.responses = joined;
	}


	/////////////////////////// Object

	/////////// Variables

	engine = null;
	// Why the circuit has no small signal: its operating point's failure, { message, unknown }, or null.
	failure = null;
	// What the input drives: "voltage", "current" or null (see the header).
	driven = null;
	// The first frequency of a sweep (#sweep) at which the equations had no solution, or null.
	gap = null;
	// The unknowns at the last frequency solved: their real parts, then their imaginary parts. Those of the adjoint are y's, the imaginary ones with their sign turned.
	solution = null;

	#size = 0;
	#equations = null;
	// Whether anything in the equations is a sum over time (a stepper's angle).
	#sums = false;
	#matrix = null;
	#adjoint = false;
	#drive = null;
	// The right-hand side of the adjoint.
	#wanted = null;
	#probes = 0;
	// What each probe reads: [{ unknown, gain }], the sum of its unknowns times their gains; null for one without a small signal.
	#reads = [];


	/////////// APIs

	// Solves the operating point of a plan's circuit (see the header) and readies its equations, or with adjoint their transpose. A plan without an input drives nothing.
	constructor(plan, adjoint = false) {
		this.#adjoint = adjoint;
		const netlist = structuredClone(plan.netlist);
		const wanted = this.#meter(netlist, plan.probes);
		this.#probes = plan.probes.length;
		const engine = new Engine(netlist, plan.options);
		this.engine = engine;
		const point = engine.sweep_point(true);
		if (!point.ok) {
			this.failure = { message: point.message, unknown: point.unknown };
			return;
		}
		this.#equations = engine.small_signal();
		this.#size = engine.unknowns;
		for (const sum of this.#equations.sums)
			if (sum !== 0) this.#sums = true;
		this.#matrix = this.#shape();
		this.#matrix.faint = engine.matrix.faint;
		this.#drive = new Float64Array(2 * this.#size);
		this.#wanted = new Float64Array(2 * this.#size);
		this.solution = new Float64Array(2 * this.#size);
		this.driven = plan.input ? this.#push(engine.devices[plan.input.element], netlist.elements[plan.input.element]) : null;
		for (const terms of wanted) this.#reads.push(this.#find(terms));
	}

	// Solves the equations at a frequency, in Hz, into solution; false where they have no solution. At 0 Hz a rate is 0, and a sum over time has no end.
	solve(frequency) {
		if (frequency === 0 && this.#sums) return false;
		this.#load(this.#matrix, frequency);
		return this.#matrix.solve(this.#drive, this.solution, true) === null;
	}

	/*
		The adjoint's solution at a frequency for a probe (see the header); false where the equations have none, or the probe no small signal. again: at the same
		frequency as the last. The real equations' transpose is that of the conjugate of the complex ones, so solution is y with its imaginary parts turned.
	*/
	solve_adjoint(index, frequency, again) {
		const terms = this.#reads[index];
		if (terms === null || (frequency === 0 && this.#sums)) return false;
		if (!again) this.#load(this.#matrix, frequency);
		this.#wanted.fill(0);
		for (const { unknown, gain } of terms) this.#wanted[unknown] += gain;
		return this.#matrix.solve(this.#wanted, this.solution, true, again) === null;
	}

	// How large, squared, what the adjoint's probe reads is for each 1 that enters the equation of row to and leaves that of row from; -1 is ground, or none. warms: the equation of a part's temperature that such a 1 enters too, and how often, { row, by }, or null (Heat.warms).
	gain(from, to, warms) {
		let real = this.#entered(to, 0) - this.#entered(from, 0);
		let imaginary = this.#entered(to, this.#size) - this.#entered(from, this.#size);
		if (warms !== null) {
			real += warms.by * this.#entered(warms.row, 0);
			imaginary += warms.by * this.#entered(warms.row, this.#size);
		}
		return real * real + imaginary * imaginary;
	}

	// Whether a probe has a small signal here.
	follows(index) {
		return !this.failure && this.#reads[index] !== null;
	}

	// The same for the input's 1 V or 1 A: its transfer function to the probe, squared.
	get driven_gain() {
		let real = 0;
		let imaginary = 0;
		for (let row = 0; row < this.#size; row++) {
			real += this.#drive[row] * this.solution[row];
			imaginary += this.#drive[row] * this.solution[row + this.#size];
		}
		return real * real + imaginary * imaginary;
	}

	// What a probe reads of the solution, { real, imaginary }: its transfer function there.
	read(index) {
		const terms = this.#reads[index];
		if (terms === null) return { real: NaN, imaginary: NaN };
		let real = 0;
		let imaginary = 0;
		for (const { unknown, gain } of terms) {
			real += gain * this.solution[unknown];
			imaginary += gain * this.solution[unknown + this.#size];
		}
		return { real: real, imaginary: imaginary };
	}


	/////////// Helpers

	// What the adjoint has for 1 that enters an equation, its real part, or from size on its imaginary one. What enters a node inside a device enters the equation of the end that it is beside too (Engine.add_node).
	#entered(row, from) {
		if (row < 0) return 0;
		const outside = this.engine.outside(row);
		return this.solution[row + from] + (outside < 0 ? 0 : this.solution[outside + from]);
	}

	// Every probe's response at each of some frequencies, [{ real, imaginary }], NaN where there is none.
	#sweep(frequencies) {
		const responses = [];
		for (let index = 0; index < this.#probes; index++) responses.push({ real: new Float64Array(frequencies.length).fill(NaN), imaginary: new Float64Array(frequencies.length).fill(NaN) });
		if (this.failure) return responses;
		for (const [point, frequency] of frequencies.entries()) {
			if (!this.solve(frequency)) {
				if (this.gap === null) this.gap = frequency;
				continue;
			}
			for (const [index, { real, imaginary }] of responses.entries()) {
				const value = this.read(index);
				real[point] = value.real;
				imaginary[point] = value.imaginary;
			}
		}
		return responses;
	}

	/*
		Puts an ammeter, a source of 0 V, before every terminal whose current a probe reads, where the element has no branch
		current of its own that is this one: so the current is an unknown of the equations. The netlist, a copy, gets the
		meters after its own elements. Returns each probe's terms: { node, sign }, { branch, sign } (the id of the element
		whose branch current it is, or whose temperature), { rotor, sign }; or null for a probe that has no small signal.
	*/
	#meter(netlist, probes) {
		const ids = new Map();
		for (const element of netlist.elements) ids.set(element.id, element);
		const meters = new Map();
		const wanted = [];
		for (const { terms } of probes) {
			const found = [];
			wanted.push(SmallSignal.linear(netlist.elements, terms) ? found : null);
			if (!SmallSignal.linear(netlist.elements, terms)) continue;
			for (const term of terms) {
				if (term.sign === 0) continue;
				if (term.node !== undefined) {
					found.push({ node: term.node, sign: term.sign });
					continue;
				}
				const own = netlist.elements[term.element];
				if (own.kind === "rotor") {
					found.push({ rotor: own.id, sign: term.sign });
					continue;
				}
				if (own.kind === "heat") {
					found.push({ branch: own.id, sign: term.sign });
					continue;
				}
				const element = own.kind === "body" ? ids.get(own.of) : own;
				const terminal = SmallSignal.terminal(own.kind, term.quantity);
				if (terminal === 0 && Engine.has_branch(element)) {
					found.push({ branch: element.id, sign: term.sign });
					continue;
				}
				const key = term.element + ' ' + terminal;
				if (!meters.has(key)) {
					let id = element.id + " current " + (terminal + 1);
					while (ids.has(id)) id += '\'';
					const node = netlist.node_count++;
					const meter = { id: id, kind: "source", type: "voltage", nodes: [element.nodes[terminal], node], waveform: { shape: "dc", value: 0 } };
					netlist.elements.push(meter);
					ids.set(id, meter);
					element.nodes[terminal] = node;
					meters.set(key, id);
				}
				found.push({ branch: meters.get(key), sign: term.sign });
			}
		}
		return wanted;
	}

	// A probe's terms (#meter) as unknowns with their gains; a node on ground adds nothing.
	#find(terms) {
		if (terms === null) return null;
		const reads = [];
		for (const term of terms) {
			if (term.rotor !== undefined) {
				const { unknown, constant } = this.engine.device(term.rotor);
				reads.push({ unknown: unknown, gain: term.sign / constant });
				continue;
			}
			const unknown = term.node !== undefined ? this.engine.row(term.node) : this.engine.branch_of(term.branch, "A probe");
			if (unknown >= 0) reads.push({ unknown: unknown, gain: term.sign });
		}
		return reads;
	}

	// The driven source's 1 V or 1 A on the right-hand side, with a source's signs (Source and Supply in Devices.js). Returns which of the two it drives, or null.
	#push(device, element) {
		if (element.kind === "supply") {
			if (device.mode !== "cv" && device.mode !== "cc") return null;
			this.#drive[device.branch] = device.mode === "cv" ? 1 : -1;
			return device.mode === "cv" ? "voltage" : "current";
		}
		if (element.type === "voltage") {
			this.#drive[device.branch] = 1;
			return "voltage";
		}
		const from = this.engine.row(element.nodes[0]);
		const to = this.engine.row(element.nodes[1]);
		if (from >= 0) this.#drive[from] -= 1;
		if (to >= 0) this.#drive[to] += 1;
		return "current";
	}

	// The matrix of twice the size, or its transpose, with an entry wherever the equations ever have one (see the header).
	#shape() {
		const { size, starts, rows, constant, rates, sums, responses } = this.#equations;
		const entry_rows = [];
		const entry_columns = [];
		for (let column = 0; column < size; column++) {
			for (let slot = starts[column]; slot < starts[column + 1]; slot++) {
				if (constant[slot] !== 0) {
					entry_rows.push(rows[slot], rows[slot] + size);
					entry_columns.push(column, column + size);
				}
				if (rates[slot] !== 0 || sums[slot] !== 0) {
					entry_rows.push(rows[slot] + size, rows[slot]);
					entry_columns.push(column, column + size);
				}
			}
		}
		for (const { row, column } of responses) {
			entry_rows.push(row, row + size, row + size, row);
			entry_columns.push(column, column + size, column, column + size);
		}
		return this.#adjoint ? new Sparse(2 * size, entry_columns, entry_rows) : new Sparse(2 * size, entry_rows, entry_columns);
	}

	// The equations' values at a frequency, into the matrix: at s = jω a rate is jω times its amount, and a sum over time 1 / jω = −j / ω of what it sums.
	#load(matrix, frequency) {
		const omega = 2 * Math.PI * frequency;
		const { size, starts, rows, constant, rates, sums, responses } = this.#equations;
		const adjoint = this.#adjoint;
		matrix.clear();
		for (let place = 0; place < size; place++) {
			for (let slot = starts[place]; slot < starts[place + 1]; slot++) {
				const row = adjoint ? place : rows[slot];
				const column = adjoint ? rows[slot] : place;
				if (constant[slot] !== 0) {
					matrix.add(row, column, constant[slot]);
					matrix.add(row + size, column + size, constant[slot]);
				}
				if (rates[slot] === 0 && sums[slot] === 0) continue;
				const imaginary = omega * rates[slot] - (sums[slot] === 0 ? 0 : sums[slot] / omega);
				// The transpose of [Re −Im; Im Re] has the two imaginary blocks' signs turned.
				matrix.add(row + size, column, adjoint ? -imaginary : imaginary);
				matrix.add(row, column + size, adjoint ? imaginary : -imaginary);
			}
		}
		for (const { row: to, column: from, at } of responses) {
			const [real, imaginary] = at(omega);
			const row = adjoint ? from : to;
			const column = adjoint ? to : from;
			matrix.add(row, column, real);
			matrix.add(row + size, column + size, real);
			matrix.add(row + size, column, adjoint ? -imaginary : imaginary);
			matrix.add(row, column + size, adjoint ? imaginary : -imaginary);
		}
	}

	/*
		The marks of a probe's response (see the header), or null where it has no size. The largest of the points, or between
		its two neighbours where the size is larger still (golden section, on the logarithm of the frequency), or DC; then
		each crossing of a level between two points (bisection, on the same scale). An end is open where the size an octave
		past it is more than #openness times the end's.
	*/
	#marks(index, frequencies, { real, imaginary }) {
		const sizes = new Float64Array(frequencies.length);
		let top = -1;
		for (let point = 0; point < sizes.length; point++) {
			sizes[point] = Math.hypot(real[point], imaginary[point]);
			if (sizes[point] > 0 && (top < 0 || sizes[point] > sizes[top])) top = point;
		}
		if (top < 0) return null;
		const last = sizes.length - 1;
		const steady = this.#at(index, 0);
		let largest = this.#summit(index, frequencies, sizes, top) || { frequency: frequencies[top], real: real[top], imaginary: imaginary[top], size: sizes[top] };
		let open = false;
		if (steady.size >= largest.size) largest = steady;
		else if (largest.frequency === frequencies[0]) open = this.#at(index, frequencies[0] / 2).size > SmallSignal.#openness * largest.size;
		else if (largest.frequency === frequencies[last]) open = this.#at(index, 2 * frequencies[last]).size > SmallSignal.#openness * largest.size;
		return {
			largest: { frequency: largest.frequency, real: largest.real, imaginary: largest.imaginary },
			open: open,
			half_power: open ? [] : this.#crossings(index, frequencies, sizes, largest.size / Math.SQRT2),
			unity: this.#crossings(index, frequencies, sizes, 1)
		};
	}

	// A probe's response at a frequency between the points, { frequency, real, imaginary, size }.
	#at(index, frequency) {
		const value = this.solve(frequency) ? this.read(index) : { real: NaN, imaginary: NaN };
		return { frequency: frequency, real: value.real, imaginary: value.imaginary, size: Math.hypot(value.real, value.imaginary) };
	}

	// The top of a peak between the neighbours of the largest point, or null where no frequency between them has a larger response.
	#summit(index, frequencies, sizes, top) {
		if (top === 0 || top === sizes.length - 1) return null;
		const ratio = (Math.sqrt(5) - 1) / 2;
		let low = Math.log(frequencies[top - 1]);
		let high = Math.log(frequencies[top + 1]);
		let left = this.#at(index, Math.exp(high - ratio * (high - low)));
		let right = this.#at(index, Math.exp(low + ratio * (high - low)));
		// A peak is flat at its top: its frequency shows to half the digits of its size.
		while (high - low > 1e-9) {
			if (left.size > right.size) {
				high = Math.log(right.frequency);
				right = left;
				left = this.#at(index, Math.exp(high - ratio * (high - low)));
			}
			else {
				low = Math.log(left.frequency);
				left = right;
				right = this.#at(index, Math.exp(low + ratio * (high - low)));
			}
		}
		const best = left.size > right.size ? left : right;
		return best.size > sizes[top] ? best : null;
	}

	// Every place between two points where a probe's size passes a level: [{ frequency, real, imaginary }].
	#crossings(index, frequencies, sizes, level) {
		const found = [];
		for (let point = 1; point < sizes.length; point++) {
			const below = sizes[point - 1] < level;
			if (!Number.isFinite(sizes[point - 1]) || !Number.isFinite(sizes[point]) || below === sizes[point] < level) continue;
			let low = frequencies[point - 1];
			let high = frequencies[point];
			let place = null;
			while (high / low - 1 > SmallSignal.#resolution) {
				const middle = Math.sqrt(low * high);
				if (middle <= low || middle >= high) break;
				place = this.#at(index, middle);
				if (place.size < level === below) low = middle;
				else high = middle;
			}
			if (place) found.push({ frequency: place.frequency, real: place.real, imaginary: place.imaginary });
		}
		return found;
	}
}
