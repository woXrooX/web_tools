/*
	circuit_simulator: the devices of one kind in the analog engine, stored in columns (roadmap step 9.8).

	A column is one flat array that holds one quantity of every device: all gate voltages, then all drain currents. A device is a place, the same in every column. So a kind's equations are one loop (evaluate in Devices.js)
	over numbers that lie next to each other in memory, and it makes no objects: before, a transistor's own equations took a tenth of the time of its load, and small objects, calls and searches the rest.
	A model's numbers at a temperature, its card, are not columns: a circuit has thousands of transistors of a few models, so the devices that have the same ones share one plain object.

	A kind says which columns it has: static columns = { numbers: [...], wholes: [...] }, the names of its Float64Arrays and of its Int32Arrays.
*/
class Bank {
	/////////////////////////// Static

	/////////// APIs

	// Whether a number is as near to another as the solver lets an unknown stand: within part of the larger one, and floor.
	static near(one, other, part, floor) {
		return Math.abs(one - other) <= part * Math.max(Math.abs(one), Math.abs(other)) + floor;
	}


	/////////////////////////// Object

	/////////// Variables

	// Its class in Devices.js.
	kind = null;
	// The devices, their cards and the columns by their names.
	devices = [];
	cards = [];
	numbers = {};
	wholes = {};
	// Every place, in order: the list that evaluate goes through when all of them are asked for.
	all = null;

	// The cards by what they are made from (card).
	#made = new Map();
	// What each device keeps of its last full evaluation (tangents), or null.
	#tangents = null;


	/////////// APIs

	// size: how many devices of the kind the netlist has.
	constructor(kind, size) {
		this.kind = kind;
		for (const name of kind.columns.numbers) this.numbers[name] = new Float64Array(size);
		for (const name of kind.columns.wholes) this.wholes[name] = new Int32Array(size);
		this.all = new Int32Array(size);
		for (let place = 0; place < size; place++) this.all[place] = place;
	}

	// How many devices it has.
	get count() {
		return this.devices.length;
	}

	// The next place, for a device.
	add(device) {
		this.cards.push(null);
		return this.devices.push(device) - 1;
	}

	/*
		Room for the numbers that each device keeps of its last full evaluation, for the option bypass (Devices.js): size of them for each, one device after another. Before there is one they are NaN, which nothing is near to.
	*/
	tangents(size) {
		if (this.#tangents === null) this.#tangents = new Float64Array(size * this.count).fill(NaN);
		return this.#tangents;
	}

	// A device whose own numbers changed has no tangent any more.
	forget(place) {
		if (this.#tangents !== null) this.#tangents[this.#tangents.length / this.count * place] = NaN;
	}

	// A card of its own for one device, whose temperature changes from iteration to iteration (Heat.js).
	give(place, card) {
		this.cards[place] = card;
		this.forget(place);
	}

	// Every array that a load writes into, for a solve beside a run (Engine.retrace).
	get written() {
		const arrays = Object.values(this.numbers).concat(Object.values(this.wholes));
		if (this.#tangents !== null) arrays.push(this.#tangents);
		return arrays;
	}

	// What a load writes for the first count devices of a list of places, one number after the other; and back from there.
	keep(list, count) {
		const kept = [];
		for (const array of this.written) {
			const width = array.length / this.count;
			for (let index = 0; index < count; index++)
				for (let at = width * list[index]; at < width * (list[index] + 1); at++) kept.push(array[at]);
		}
		return kept;
	}

	put_back(list, count, kept) {
		let from = 0;
		for (const array of this.written) {
			const width = array.length / this.count;
			for (let index = 0; index < count; index++)
				for (let at = width * list[index]; at < width * (list[index] + 1); at++) array[at] = kept[from++];
		}
	}

	// The card of a key, made by make where no other device has asked for it yet.
	card(key, make) {
		let card = this.#made.get(key);
		if (card === undefined) {
			card = make();
			this.#made.set(key, card);
		}
		return card;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#made, this.#tangents];
	}

	set privates(values) {
		[this.#made, this.#tangents] = values;
	}
}
