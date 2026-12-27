/*
	circuit_simulator: the gate-level parts as transistors (roadmap step 7.6), without the DOM: for each kind of gate, latch and flip-flop a cell of
	BS170 and BS250, drawn with a pen (Pen.js), that does the same. A gate whose level is "switch", or that is in a block of gates alone that runs so, has its
	cell in its place in the network of switches (SwitchBlocks.js, Switches.js). Tests/cells.js tests them.

	They are static CMOS circuits, each a row of stages. In a stage P-channels join the output to the supply and N-channels join it to ground, never both at
	rest: transistors in series conduct when all of them do, and rows of them side by side when one row does. So a stage alone always turns something over:
	- NOT, NAND, NOR (N. H. E. Weste and D. M. Harris, CMOS VLSI Design, 4th edition (2011), sections 1.4.1, 1.4.2 and 1.4.4). AND, OR and a buffer are one
	  of these with an inverter after it. With more than four inputs there are two gates and one that joins them, as more transistors in
	  series would make it slow.
	- Exclusive OR of two inputs: a compound gate (section 1.4.5) that has both inputs and their complements, 12 transistors. With more inputs, such gates one after the other.
	- A tri-state buffer: two transistors at the output, one of them on while it is enabled and neither while it is not, each with a gate before it.
	- Latches and flip-flops of NAND gates, whose outputs lead back to inputs. The D flip-flop is the one of six NAND gates, as in the logic diagram
	  of TI's SN7474 (SDLS119) and in J. D. Carpinelli's figure 6.18, "Internal design of the positive edge-triggered D flip-flop with preset and clear"
	  (NJIT, 2023): two latches hold what comes in by the clock's edge, and set or clear the third. The JK flip-flop is the same with four
	  gates before it, which make D of J, K and what it holds, and an inverter at its clock.

	What they are not: the circuits inside a 74HC or a 74LS chip. Those are other, far smaller transistors, and bipolar ones in a 74LS. These cells do
	the same as the gates and show how a gate is made of transistors. Their times are those of BS170 and BS250.

	A cell (of) is one for each kind of part, whatever its times: { key, block, pins, nets, transistors, starts }.
	block: a definition as Blocks.js has them, with a port for each terminal of the part, in its order, then VDD and GND.
	pins: [{ name, direction }], those of the part, without the two for the supply.
	nets: the name of each of its nets or null: first the pins', then VDD, GND and those inside.
	transistors: [{ id, card, gate, drain, source }], the last three places in nets.
	starts: for a part that has a state [[net, value]]: what these of its nets have at the start when it holds a 1, with a 0 the complement of each; the others follow
	from them.
*/
class GateCells {
	/////////////////////////// Static

	/////////// Variables

	// The transistors that the cells are made of, by their cards (Models.mosfets); and the most of them that one has in series.
	static channels = { n: "BS170", p: "BS250" };
	static most_series = 4;
	// Goes up when the circuit of a cell changes, so that checks made with the one before no longer count (Levels.print).
	static version = 1;

	static #supply = "VDD";
	static #ground = "GND";

	// The distance between two columns of transistors and between two in a column, how many columns stand in one row, and the room between two rows.
	static #column = 12;
	static #height = 4;
	static #columns = 9;
	static #gap = 8;

	// The cells made so far, by their keys.
	static #known = new Map();

	/*
		For each type of part what its cell is made of: a function of its values and its pins' names that gives { stages, starts }: stages: [{ output, up, down }],
		up and down the rows of transistors from the output to the supply and to ground, each a list of the nets at their gates, the first
		one's nearest to the output; starts: see the header, by names.
	*/
	static #designs = {
		logic_not: () => ({ stages: [this.#not('A', 'Y')] }),
		logic_buffer: () => ({ stages: [this.#not('A', "nY"), this.#not("nY", 'Y')] }),
		logic_and: (values, pins) => this.#gathered(pins.slice(0, -1), true, false),
		logic_nand: (values, pins) => this.#gathered(pins.slice(0, -1), true, true),
		logic_or: (values, pins) => this.#gathered(pins.slice(0, -1), false, false),
		logic_nor: (values, pins) => this.#gathered(pins.slice(0, -1), false, true),
		logic_xor: (values, pins) => this.#exclusive(pins.slice(0, -1), false),
		logic_xnor: (values, pins) => this.#exclusive(pins.slice(0, -1), true),
		logic_tristate: ({ enabled }, [data, enable, output]) => {
			const [on, off] = enabled === '1' ? [enable, "nEN"] : ["EN", enable];
			return { stages: [this.#not(enable, enabled === '1' ? off : on), this.#nand([data, on], "nUP"), this.#nor([data, off], "DOWN"), { output: output, up: [["nUP"]], down: [["DOWN"]] }] };
		},
		logic_sr_latch: (values, [set, reset, q, not]) => ({ stages: this.#latch(set, reset, q, not), starts: [[q, 1], [not, 0]] }),
		logic_d_latch: (values, [data, enable, q, not]) => ({
			stages: [this.#not(data, "nD"), this.#nand([data, enable], "nS"), this.#nand(["nD", enable], "nR"), ...this.#latch("nS", "nR", q, not)],
			starts: [[q, 1], [not, 0]]
		}),
		logic_d_flipflop: (values, [data, clock, q, not, ...controls]) => this.#flipflop(data, clock, q, not, controls),
		logic_jk_flipflop: (values, [j, k, clock, q, not, ...controls]) => {
			const { stages, starts } = this.#flipflop('D', "nCLK", q, not, controls);
			return { stages: [this.#not(k, "nK"), this.#nand([j, not], "nSET"), this.#nand(["nK", q], "nKEEP"), this.#nand(["nSET", "nKEEP"], 'D'), this.#not(clock, "nCLK"), ...stages], starts: starts };
		}
	};


	/////////// APIs

	// Whether a part is one that has a cell: a gate, a latch or a flip-flop, and not what drives, shows or joins wires.
	static has(part) {
		return Object.hasOwn(this.#designs, part.type);
	}

	// Whether a part is set to run as its cell.
	static runs(part) {
		return part.level === "switch" && this.has(part);
	}

	// A part's cell (see the header).
	static of(part) {
		const pins = Parts.pin_names(part);
		const key = part.type + ' ' + pins.join(' ');
		if (!this.#known.has(key)) this.#known.set(key, this.#made(part, pins, key));
		return this.#known.get(key);
	}

	// How many transistors a part's cell has.
	static count(part) {
		return this.of(part).transistors.length;
	}

	// A part's cell as a definition of its own, which whoever asks for it may change.
	static block(part) {
		return JSON.parse(JSON.stringify(this.of(part).block));
	}


	/////////// Helpers

	// ---- stages ----

	static #not(input, output) {
		return { output: output, up: [[input]], down: [[input]] };
	}

	static #nand(inputs, output) {
		const up = [];
		for (const input of inputs) up.push([input]);
		return { output: output, up: up, down: [inputs] };
	}

	static #nor(inputs, output) {
		const down = [];
		for (const input of inputs) down.push([input]);
		return { output: output, up: [inputs], down: down };
	}

	// AND, or else OR, of any number of inputs, or its complement: inverts.
	static #gathered(inputs, and, inverts) {
		const gate = (from, to) => and ? this.#nand(from, to) : this.#nor(from, to);
		if (inputs.length <= this.most_series) return { stages: inverts ? [gate(inputs, 'Y')] : [gate(inputs, "nY"), this.#not("nY", 'Y')] };
		const half = Math.ceil(inputs.length / 2);
		const stages = [gate(inputs.slice(0, half), "n1"), gate(inputs.slice(half), "n2")];
		const halves = ["n1", "n2"];
		const whole = inverts ? "nY" : 'Y';
		stages.push(and ? this.#nor(halves, whole) : this.#nand(halves, whole));
		if (inverts) stages.push(this.#not("nY", 'Y'));
		return { stages: stages };
	}

	// Exclusive OR of any number of inputs, or its complement: of two at a time, until two are left.
	static #exclusive(inputs, inverts) {
		const stages = [];
		const join = (a, b, output, turned) => {
			for (const one of [a, b]) stages.push(this.#not(one, 'n' + one));
			const [same, differ] = [[[a, b], ['n' + a, 'n' + b]], [[a, 'n' + b], ['n' + a, b]]];
			// Two P-channels in series conduct when both gates are 0.
			stages.push({ output: output, up: turned ? same : differ, down: turned ? differ : same });
		};
		let left = inputs;
		let made = 0;
		while (left.length > 2) {
			const next = [];
			for (let index = 0; index + 1 < left.length; index += 2) {
				next.push('T' + ++made);
				join(left[index], left[index + 1], 'T' + made, false);
			}
			if (left.length % 2) next.push(left[left.length - 1]);
			left = next;
		}
		join(left[0], left[1], 'Y', inverts);
		return { stages: stages };
	}

	// Two crossed NAND gates, set and reset by a 0.
	static #latch(set, reset, q, not) {
		return [this.#nand([set, not], q), this.#nand([reset, q], not)];
	}

	/*
		Six NAND gates (see the header). While the clock is 0, N2 and N3 are 1 and the last two hold. As it rises, one of N2 and N3 goes to 0, by what D was, and
		keeps it out of the way from there on. controls: the names of its set and reset pins that there are; one that is not has no transistors.
	*/
	static #flipflop(data, clock, q, not, controls) {
		const set = controls.length > 1 ? [controls[0]] : [];
		const reset = controls.slice(-1);
		return {
			stages: [
				this.#nand(["N2", "N4", ...set], "N1"),
				this.#nand(["N1", clock, ...reset], "N2"),
				this.#nand(["N2", "N4", clock], "N3"),
				this.#nand(["N3", data, ...reset], "N4"),
				this.#nand(["N2", not, ...set], q),
				this.#nand(["N3", q, ...reset], not)
			],
			starts: [[q, 1], [not, 0], ["N2", 0], ["N3", 1]]
		};
	}

	// ---- the cell ----

	static #made(part, pins, key) {
		const { stages, starts = [] } = this.#designs[part.type](part.values, pins);
		const roles = Parts.types[part.type].logic.roles(part);
		const listed = [];
		for (const [index, name] of pins.entries()) listed.push({ name: name, direction: roles[index] === "in" ? "input" : "output" });
		const pen = new Pen();
		this.#draw(pen, stages, listed);
		const sheet = Circuit.sheet(pen.parts, pen.wires);
		Blocks.settle_ports(sheet.parts);
		const { label } = Parts.types[part.type];
		const block = { id: "cell " + key, name: label + " as transistors", about: '', parts: sheet.parts, wires: sheet.wires, notes: [], view: null };
		// The nets of the drawing: a port's has its name, and so has one with a label.
		const drawn = Circuit.connections(sheet);
		const places = new Map();
		const names = [];
		const place = (terminal, name = null) => {
			const root = drawn.find(terminal.key);
			if (!places.has(root)) {
				places.set(root, names.length);
				names.push(name);
			}
			if (name !== null && names[places.get(root)] === null) names[places.get(root)] = name;
			return places.get(root);
		};
		for (const kind of ["port", "net_label"])
			for (const terminal of drawn.terminals)
				if (terminal.part.type === kind) place(terminal, terminal.part.name);
		const transistors = new Map();
		for (const terminal of drawn.terminals) {
			const { model } = Parts.types[terminal.part.type];
			if (!model) continue;
			const { id } = terminal.part;
			if (!transistors.has(id)) transistors.set(id, { id: id, card: model, gate: -1, drain: -1, source: -1 });
			transistors.get(id)[["gate", "drain", "source"][terminal.index]] = place(terminal);
		}
		const numbered = [];
		for (const [name, value] of starts) numbered.push([names.indexOf(name), value]);
		return { key: key, block: block, pins: listed, nets: names, transistors: Array.from(transistors.values()), starts: numbered };
	}

	/*
		Draws the stages side by side, in rows, each between a rail of the supply at its top and one of ground at its bottom. What a gate is on, the name at it says. The
		supply comes down at the left of the rows, and ground at their right.
	*/
	static #draw(pen, stages, pins) {
		const rows = [[]];
		let used = 0;
		for (const stage of stages) {
			const width = Math.max(stage.up.length, stage.down.length);
			if (used && used + width > this.#columns) {
				rows.push([]);
				used = 0;
			}
			rows[rows.length - 1].push({ stage: stage, column: used });
			used += width;
		}
		let columns = 0;
		for (const row of rows) {
			const { stage, column } = row[row.length - 1];
			columns = Math.max(columns, column + Math.max(stage.up.length, stage.down.length));
		}
		// Where the last column's transistors end.
		const right = this.#column * (columns - 1) + 2;
		const [from, to] = [-8, right + 4];
		let top = 0;
		let last = null;
		const tops = [];
		const bottoms = [];
		for (const row of rows) {
			let [above, below] = [0, 0];
			for (const { stage } of row) {
				for (const path of stage.up) above = Math.max(above, path.length);
				for (const path of stage.down) below = Math.max(below, path.length);
			}
			const middle = top + this.#height * above + 2;
			const bottom = middle + 2 + this.#height * below;
			for (const { stage, column } of row) last = this.#draw_stage(pen, stage, this.#column * column, top, middle, bottom, stage !== stages[stages.length - 1]);
			const { stage, column } = row[row.length - 1];
			const end = this.#column * (column + Math.max(stage.up.length, stage.down.length) - 1) + 2;
			pen.wire([rows.length > 1 ? from : 2, top], [Math.max(2, this.#column * (column + stage.up.length - 1) + 2), top]);
			pen.wire([2, bottom], [rows.length > 1 ? to : end, bottom]);
			tops.push(top);
			bottoms.push(bottom);
			top = bottom + this.#gap;
		}
		if (rows.length > 1) {
			pen.rail(from, tops[0], tops[tops.length - 1]);
			pen.rail(to, bottoms[0], bottoms[bottoms.length - 1]);
		}
		pen.rail(2, tops[0] - 2, tops[0]);
		pen.rail(2, bottoms[bottoms.length - 1], bottoms[bottoms.length - 1] + 2);
		// The ports, in the order of the part's pins: those of the inputs at the left, each with its name beside it, and the outputs at the right, the last stage's with a wire, over which its name stands where gates are on it.
		const beside = to + 10;
		let inside = false;
		for (const { up, down } of stages)
			for (const path of up.concat(down)) inside = inside || path.includes(last.output);
		if (inside) pen.label(last.output, last.at[0] + 1, last.at[1], 3);
		let [inputs, outputs] = [0, 0];
		for (const { name, direction } of pins) {
			if (direction === "input") {
				const height = tops[0] + 2 + 4 * inputs++;
				pen.input(name, from - 14, height, from - 10);
				pen.label(name, from - 10, height, 0);
				continue;
			}
			if (last.output === name) {
				pen.output(name, beside, last.at[1], last.at);
				continue;
			}
			const height = tops[0] + 2 + 4 * outputs++;
			pen.output(name, beside, height, [beside - 4, height]);
			pen.label(name, beside - 4, height, 2);
		}
		pen.supply(2, tops[0] - 2, this.#supply, [2, bottoms[bottoms.length - 1] + 2]);
	}

	// One stage, its first column at x, between the heights of its rails and of its output: { output, at }, its net and the right end of its wire. named: whether its net's name stands there.
	static #draw_stage(pen, { output, up, down }, x, top, middle, bottom, named) {
		const ends = new Map();
		for (const [index, path] of up.entries()) {
			const at = x + this.#column * index;
			for (const [place, name] of path.toReversed().entries()) {
				pen.pmos(at, top + 2 + this.#height * place);
				pen.label(name, at, top + 2 + this.#height * place);
			}
			ends.set(at + 2, [top + this.#height * path.length, middle]);
		}
		for (const [index, path] of down.entries()) {
			const at = x + this.#column * index;
			const first = bottom - this.#height * path.length;
			for (const [place, name] of path.entries()) {
				pen.nmos(at, first + 2 + this.#height * place);
				pen.label(name, at, first + 2 + this.#height * place);
			}
			ends.set(at + 2, [ends.has(at + 2) ? ends.get(at + 2)[0] : middle, first]);
		}
		for (const [at, [from, to]] of ends)
			if (from !== to) pen.rail(at, from, to);
		const last = Math.max(...ends.keys());
		if (last > x + 2) pen.wire([x + 2, middle], [last, middle]);
		if (named) pen.label(output, last, middle, 0);
		return { output: output, at: [last, middle] };
	}
}
