/*
	circuit_simulator: what the devices add to the analog engine's equations, laid out once (roadmap step 9.8).

	At every load a device adds numbers to the same entries of the matrix and of the right-hand side; only the numbers change. So its setup declares each of these additions once (Engine's add_conductance,
	add_flow, add_current, add_entry and add_source), and gets the place of a term, a number of its own in values. A load then has two halves: every device writes its terms (evaluate in Devices.js), and
	add goes once through the list of additions. SPICE's devices keep pointers into the matrix for the same reason; here no entry is looked for twice.

	The order. A sum of floating-point numbers depends on the order of its parts. The list goes through the devices in the netlist's order, and through each one's additions in the order that it declared them,
	so every entry gets its parts in the same order always. A part that is not there now, as a charge's current at an operating point, is 0: added to a sum that began at 0, it changes no bit.
*/
class Terms {
	/////////////////////////// Static

	/////////// Variables

	// The place of a number that is always 1, for the entries that never change.
	static one = 0;


	/////////////////////////// Object

	/////////// Variables

	// The numbers that the devices write, each at its place.
	values = new Float64Array(64);
	// How many additions there are, and where in the list those of each device begin: device k's are starts[k] to starts[k + 1] - 1 (lay_out).
	length = 0;
	starts = null;

	#count = 0;
	// What was declared, in that order: the device, by its place in the netlist; the entry, with column -1 for the right-hand side; the term, and 1 or -1, what it counts there.
	#declared = [];
	// The list: where each addition goes in the equations' numbers (Sparse.sums), its entry, its term and its sign.
	#slots = null;
	#rows = null;
	#columns = null;
	#places = null;
	#signs = null;


	/////////// APIs

	constructor() {
		this.take(1);
	}

	// Room for a term, with a first value; returns its place.
	take(value = 0) {
		if (this.#count === this.values.length) {
			const values = new Float64Array(2 * this.#count);
			values.set(this.values);
			this.values = values;
		}
		this.values[this.#count] = value;
		return this.#count++;
	}

	// A term is added to an entry, or with column -1 to a right-hand side, at every load. An unknown below 0 is ground, which has no equation and no voltage of its own to solve for.
	declare(device, row, column, term, sign) {
		if (row >= 0) this.#declared.push({ device: device, row: row, column: column, term: term, sign: sign });
	}

	// The list, once every device has declared what it adds: in the devices' order, and for each in its own. matrix: Sparse or Matrix, with the entries reserved.
	lay_out(device_count, matrix) {
		const starts = new Int32Array(device_count + 1);
		for (const { device } of this.#declared) starts[device + 1]++;
		for (let device = 0; device < device_count; device++) starts[device + 1] += starts[device];
		const filled = starts.slice();
		this.length = this.#declared.length;
		this.#slots = new Int32Array(this.length);
		this.#rows = new Int32Array(this.length);
		this.#columns = new Int32Array(this.length);
		this.#places = new Int32Array(this.length);
		this.#signs = new Float64Array(this.length);
		for (const { device, row, column, term, sign } of this.#declared) {
			const at = filled[device]++;
			this.#slots[at] = column < 0 ? matrix.right + row : matrix.slot(row, column);
			this.#rows[at] = row;
			this.#columns[at] = column;
			this.#places[at] = term;
			this.#signs[at] = sign;
		}
		this.starts = starts;
		this.#declared = [];
	}

	// The equation of each addition.
	get rows() {
		return this.#rows;
	}

	// Adds the additions from one place in the list up to another into the equations' numbers.
	add(sums, from, to) {
		const values = this.values;
		const slots = this.#slots;
		const places = this.#places;
		const signs = this.#signs;
		for (let at = from; at < to; at++) sums[slots[at]] += signs[at] * values[places[at]];
	}

	// The equations and the unknowns of one device's additions, -1 for a right-hand side.
	of(device) {
		return { rows: this.#rows.subarray(this.starts[device], this.starts[device + 1]), columns: this.#columns.subarray(this.starts[device], this.starts[device + 1]) };
	}

	/*
		The additions once more, by their equations: { starts, slots, columns, places, signs, devices }, where the k-th equation of the list order has those from starts[k] to starts[k + 1] - 1, in the devices' order and for each device in its
		own, as add goes through them. So a part of the equations is a stretch of the lists (Resting.js), and every entry gets its parts in the same order as when all are added. order: every equation, once. devices: whose each addition is.
	*/
	by_rows(order) {
		const place_of = new Int32Array(order.length);
		for (let place = 0; place < order.length; place++) place_of[order[place]] = place;
		const starts = new Int32Array(order.length + 1);
		for (const row of this.#rows) starts[place_of[row] + 1]++;
		for (let place = 0; place < order.length; place++) starts[place + 1] += starts[place];
		const filled = starts.slice();
		const slots = new Int32Array(this.length);
		const columns = new Int32Array(this.length);
		const places = new Int32Array(this.length);
		const signs = new Float64Array(this.length);
		const devices = new Int32Array(this.length);
		for (let device = 0; device < this.starts.length - 1; device++)
			for (let at = this.starts[device]; at < this.starts[device + 1]; at++) {
				const to = filled[place_of[this.#rows[at]]]++;
				slots[to] = this.#slots[at];
				columns[to] = this.#columns[at];
				places[to] = this.#places[at];
				signs[to] = this.#signs[at];
				devices[to] = device;
			}
		return { starts: starts, slots: slots, columns: columns, places: places, signs: signs, devices: devices };
	}

	// The numbers of a device's terms, added to a list; and back from there, from a place in it on. Returns where the next device's begin.
	keep(device, kept) {
		for (let at = this.starts[device]; at < this.starts[device + 1]; at++) kept.push(this.values[this.#places[at]]);
	}

	put_back(device, kept, from) {
		for (let at = this.starts[device]; at < this.starts[device + 1]; at++) this.values[this.#places[at]] = kept[from++];
		return from;
	}

	// The same as add for one device, whose additions the notes are told of (SolveNotes.js), but for the terms that it says are not there now.
	add_noted(sums, device, notes) {
		for (let at = this.starts[device]; at < this.starts[device + 1]; at++) {
			const value = this.#signs[at] * this.values[this.#places[at]];
			sums[this.#slots[at]] += value;
			if (notes.absent.includes(this.#places[at])) continue;
			if (this.#columns[at] < 0) notes.source(this.#rows[at], value);
			else notes.entry(this.#rows[at], this.#columns[at], value);
		}
	}
}
