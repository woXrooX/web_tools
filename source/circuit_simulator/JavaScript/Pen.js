/*
	circuit_simulator: draws the sheets of the tool's own blocks, without the DOM: those of the chips (Chips.js, roadmap step 6.9) and those of
	the arithmetic and memory blocks (Modules.js, step 7.1).

	A pen keeps what was drawn as parts and wires, the lists that Circuit.sheet takes. What draws a part returns the point where its output
	is, or several points by the names of its pins, for the next part or wire to start from. A gate's times are in nanoseconds; one that is
	given none has the typical ones of its 74HC datasheet (LogicParts.js).
*/
class Pen {
	/////////////////////////// Object

	/////////// Variables

	parts = [];
	wires = [];


	/////////// APIs

	// Ports, their points at (x, y): one that something comes in by at the left, with a wire to the right as far as an x, one that something goes out by at the right, with a wire from a point.
	input(name, x, y, to = null) {
		this.parts.push(["port", x, y, 2, { direction: "input" }, name]);
		if (to !== null) this.wire([x, y], [to, y]);
	}

	output(name, x, y, from = null) {
		this.parts.push(["port", x, y, 0, { direction: "output" }, name]);
		if (from) this.wire(from, [x, y]);
	}

	both(name, x, y, rotation) {
		this.parts.push(["port", x, y, rotation, { direction: "both" }, name]);
	}

	// The same above and below what they belong to, as a carry that runs down a column.
	input_above(name, x, y) {
		this.parts.push(["port", x, y, 3, { direction: "input" }, name]);
	}

	output_below(name, x, y) {
		this.parts.push(["port", x, y, 1, { direction: "output" }, name]);
	}

	/*
		A bus's port and a splitter beside it, for as many bits as the name has, bit 0 at the top. bus_input: the port at (x, y); returns where the bits are.
		bus_output: gathers its bits from some points, one below the other, around y; x is where the splitter has them.
	*/
	bus_input(name, x, y) {
		const { width } = Buses.parse(name);
		this.input(name, x, y, x + 2);
		this.parts.push(["bus_splitter", x + 2, y, 0, { width: width, each: 1 }]);
		const points = [];
		for (let bit = 0; bit < width; bit++) points.push([x + 6, y + 2 * bit]);
		return points;
	}

	bus_output(name, points, x, y) {
		const top = y - points.length + 1;
		this.gather(points, x, y);
		this.parts.push(["bus_splitter", x + 4, top, 0, { width: points.length, each: 1 }, null, true]);
		this.output(name, x + 6, top, [x + 4, top]);
	}

	// The supply's port over the ground's, or each where it is given.
	supply(x, y, name = "VCC", ground = [x, y + 4]) {
		this.parts.push(["port", x, y, 3, { direction: "power" }, name], ["port", ground[0], ground[1], 1, { direction: "ground" }, "GND"]);
	}

	// A net's name at a point, written to its left (2), to its right (0), below it (1) or above it (3).
	label(name, x, y, rotation = 2) {
		this.parts.push(["net_label", x, y, rotation, null, name]);
	}

	// A wire as every other in the tool: with no point twice, and none in the middle of a straight run. Else a file would give the block back changed, and placing it once more would add another one.
	wire(...points) {
		this.wires.push(Circuit.simplify(points));
	}

	// A wire straight down past each of some heights.
	rail(x, ...heights) {
		this.wire([x, Math.min(...heights)], [x, Math.max(...heights)]);
	}

	// Gates: and, nand, or, nor, xor, with their inputs two apart around y.
	gate(kind, inputs, x, y, rise, fall) {
		this.#part("logic_" + kind, x, y, { inputs: inputs }, { rise: rise, fall: fall });
		return [x + 6, y];
	}

	not(x, y, rise, fall) {
		this.#part("logic_not", x, y, {}, { rise: rise, fall: fall });
		return [x + 4, y];
	}

	buffer(x, y, rise, fall) {
		this.#part("logic_buffer", x, y, {}, { rise: rise, fall: fall });
		return [x + 4, y];
	}

	// A buffer that drives while the net enable is 1.
	tristate(x, y, enable, rise, fall) {
		this.#part("logic_tristate", x, y, {}, { rise: rise, fall: fall });
		this.label(enable, x + 2, y + 2, 1);
		return [x + 4, y];
	}

	// The same the other way round, from right to left, its input at (x + 4, y).
	tristate_back(x, y, enable, rise, fall) {
		this.#part("logic_tristate", x + 4, y, {}, { rise: rise, fall: fall }, true);
		this.label(enable, x + 2, y + 2, 1);
		return [x, y];
	}

	/*
		A select of a decoder and its complement, each on a rail of its own: a row at y with an inverter and a second one behind it, the first one's
		output on the rail at x, the second one's on the next, two further. uses: at which heights a gate needs the complement, and at which the select. times: each inverter's.
	*/
	select(name, y, x, uses, times) {
		this.input(name, 0, y, 4);
		this.wire(this.not(4, y, ...times[0]), [12, y]);
		this.wire([10, y], [10, y + 2], [x, y + 2]);
		this.wire(this.not(12, y, ...times[1]), [x + 2, y]);
		this.rail(x, y + 2, ...uses[0]);
		this.rail(x + 2, y, ...uses[1]);
	}

	// Flip-flops. clock and reset: the nets that these pins are on, by their names; reset is null for one without. Returns where Q and its complement are.
	d_flipflop(x, y, clock, reset, times) {
		this.#part("logic_d_flipflop", x, y, { controls: reset ? "reset" : "none" }, times);
		this.label(clock, x, y + 2);
		if (reset) this.label(reset, x + 3, y + 4, 1);
		return { q: [x + 6, y], nq: [x + 6, y + 2] };
	}

	jk_flipflop(x, y, times) {
		this.#part("logic_jk_flipflop", x, y, { controls: "reset" }, times);
		return { q: [x + 6, y], nq: [x + 6, y + 4] };
	}

	// An instance of another block of the library, its box's top left corner at (x, y), under a name of its own or, without one, the next free one. Returns where its pins are, by their names.
	block(id, x, y, name = null) {
		this.parts.push([Blocks.type_of(id), x, y, 0, null, null, false, name]);
		const points = {};
		for (const { name, at } of Blocks.pins(Blocks.library(Blocks.library_prefix + id))) points[name] = [x + at[0], y + at[1]];
		return points;
	}

	// The MOSFETs of Gates.js, their gates at (x, y): a BS170 with its drain two above and its source two below, and a BS250 with its source above and its drain below, both two to the right.
	nmos(x, y) {
		this.parts.push(["nmos_bs170", x, y, 0, null, null]);
	}

	pmos(x, y) {
		this.parts.push(["pmos_bs250", x, y, 2, null, null, true]);
	}

	/*
		Wires from some points, one below the other, to the inputs of a gate at (x, y), as many: each with one step, so that none lies on
		another. The outermost ones step last, nearest to the gate.
	*/
	gather(points, x, y) {
		for (const [index, [from, height]] of points.entries()) {
			const to = y + 2 * index - points.length + 1;
			if (height === to) {
				this.wire([from, height], [x, to]);
				continue;
			}
			const step = x - 1 - (height < to ? index : points.length - 1 - index);
			this.wire([from, height], [step, height], [step, to], [x, to]);
		}
	}


	/////////// Helpers

	#part(type, x, y, values, times, flip = false) {
		const own = {};
		// 9 ns is 9e-9, and not 9 times 1e-9, which is a little more.
		for (const [key, value] of Object.entries(times)) {
			if (value === undefined) continue;
			own.timing = "own";
			own[key] = Number(value + "e-9");
		}
		this.parts.push([type, x, y, 0, Object.assign(own, values), null, flip]);
	}
}
