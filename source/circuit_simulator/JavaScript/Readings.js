/*
	circuit_simulator: what the devices of the analog engine measure, as numbers in one array (roadmap step 9.8), without the DOM.

	A device's measure gives an object, for whoever asks about one device. The ratings of all parts are watched at every time point (Ratings.js), and everything is measured for every picture (Simulation.js). For thousands of transistors, each of
	them seven elements, making those objects took longer than the solver did. So here each element that is asked for has a seat, and four numbers from 4 times that on: its voltage, its current, its power, and its second, 0 where it has
	none (measure in Devices.js). A kind that a circuit has many of writes them itself (read), and any other device is asked for its measure. Both are the same to the last bit (Tests/mistakes.js).
*/
class Readings {
	/////////////////////////// Static

	/////////// Variables

	// The place of each quantity among an element's numbers, and how many these are.
	static quantities = { voltage: 0, current: 1, power: 2, second: 3 };
	static width = 4;


	/////////////////////////// Object

	/////////// Variables

	values = null;

	#engine = null;
	// The kinds that write their own numbers: [{ kind, devices, seats }]. And the other devices: [{ device, seat }].
	#kinds = [];
	#others = [];


	/////////// APIs

	// elements: the places of the elements in the netlist, each once, in the order of their seats.
	constructor(engine, elements) {
		this.#engine = engine;
		const lists = new Map();
		let seat = 0;
		for (const element of elements) {
			const device = engine.devices[element];
			const kind = device.constructor;
			if (!kind.read) this.#others.push({ device: device, seat: seat });
			else {
				if (!lists.has(kind)) lists.set(kind, { devices: [], seats: [] });
				lists.get(kind).devices.push(device);
				lists.get(kind).seats.push(seat);
			}
			seat++;
		}
		this.values = new Float64Array(Readings.width * seat);
		for (const [kind, { devices, seats }] of lists) this.#kinds.push({ kind: kind, devices: devices, seats: Int32Array.from(seats) });
	}

	// Reads all of them from the engine's present solution.
	take() {
		const { values } = this;
		for (const { kind, devices, seats } of this.#kinds) kind.read(this.#engine, devices, seats, values);
		for (const { device, seat } of this.#others) {
			const { voltage, current, power, second } = device.measure(this.#engine);
			const at = Readings.width * seat;
			values[at] = voltage;
			values[at + 1] = current;
			values[at + 2] = power;
			values[at + 3] = second || 0;
		}
	}
}
