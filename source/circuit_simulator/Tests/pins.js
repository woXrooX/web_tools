/*
	circuit_simulator: tests of parts that get other pins (2026-12-29), run by run.js in Node: a gate with another number of inputs, a SPICE netlist with another text, a block with other ports. What is on them stays on them, and nothing
	else comes to it (Wiring.plan_pins, Wiring.apply_pins, Circuit.revalue, Blocks.refresh), or the change is refused and nothing moves.

	The nets before and after are compared by the names of the pins and the wires, whatever way the wires took. A pin that comes has to be on a net of its own, or on what waited for it at its place: the ends of wires, or one pin with
	nothing at it. The random boards (xorshift32, as the solver tests use) have a part with a label, a wire, a bent wire, another part or nothing at each of its pins, and other parts and wires around it.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const packages = lookup("Packages");
	const check = (label, passed, value, limit) => ({ label: label, value: String(value), limit: String(limit), unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, value, expected);
	const none = (label, wrong) => check(label, wrong.length === 0, wrong.length ? wrong.length + ", as " + wrong[0] : "none", "none");
	const counts = [2, 3, 4, 5, 8];

	const add = (sheet, type, x, y, { rotation = 0, flip = false, values = {}, name = null } = {}) => {
		const part = parts.create(type, x, y, sheet.parts);
		parts.orient(part, { rotation: rotation, flip: flip });
		Object.assign(part.values, values);
		if (name !== null) part.name = name;
		sheet.parts.push(part);
		return part;
	};
	const wire = (sheet, points) => {
		const simple = circuit.simplify(points);
		if (simple.length > 1) sheet.wires.push({ id: circuit.next_wire_id(sheet), points: simple });
	};
	const label = (sheet, name, [x, y], rotation = 0) => add(sheet, "net_label", x, y, { name: name, rotation: rotation });

	// Every pin by its part's id and its name, or its place where it has none, and every wire by its id: Map(name -> { net, part, index }).
	const nets = (sheet) => {
		const connections = circuit.connections(sheet);
		const found = new Map();
		for (const { id, points } of sheet.wires) found.set(id, { net: connections.find(circuit.key(points[0][0], points[0][1])), part: null, index: null });
		for (const part of sheet.parts) {
			const names = parts.pin_names(part) || [];
			for (const [index, [x, y]] of parts.terminals(part).entries()) found.set(part.id + '.' + (index < names.length ? names[index] : index), { net: connections.find(circuit.key(x, y)), part: part, index: index });
		}
		return found;
	};
	// Whether only the ends of wires are at a pin, or one other pin alone.
	const waited = (sheet, { part, index }) => {
		const [x, y] = parts.terminals(part)[index];
		let [ends, passing, pins] = [0, 0, 0];
		for (const { points } of sheet.wires) {
			let on = false;
			for (let place = 0; place < points.length - 1; place++)
				if (circuit.on_segment([x, y], points[place], points[place + 1])) on = true;
			if (!on) continue;
			let end = false;
			for (const [at_x, at_y] of [points[0], points[points.length - 1]])
				if (at_x === x && at_y === y) end = true;
			if (end) ends++;
			else passing++;
		}
		for (const other of sheet.parts)
			for (const [place, [at_x, at_y]] of parts.terminals(other).entries())
				if (at_x === x && at_y === y && (other !== part || place !== index)) pins++;
		return !passing && (!pins || (pins === 1 && !ends));
	};
	// What a change did that it must not do: the first thing found, or ''.
	const wrong_after = (sheet, before) => {
		const after = nets(sheet);
		const [into, out_of, sizes] = [new Map(), new Map(), new Map()];
		for (const [name, { net }] of after) {
			sizes.set(net, (sizes.get(net) || 0) + 1);
			if (!before.has(name)) continue;
			const was = before.get(name).net;
			if (into.has(net) && into.get(net) !== was) return name + " is joined to another net";
			if (out_of.has(was) && out_of.get(was) !== net) return name + " is off its net";
			into.set(net, was);
			out_of.set(was, net);
		}
		for (const [name, pin] of after)
			if (pin.part && !before.has(name) && sizes.get(pin.net) > 1 && !waited(sheet, pin)) return name + " comes to something";
		for (const { id, points } of sheet.wires) {
			if (points.length < 2 || JSON.stringify(circuit.simplify(points)) !== JSON.stringify(points)) return id + " has a point too many";
			for (let index = 1; index < points.length; index++)
				if (points[index][0] !== points[index - 1][0] && points[index][1] !== points[index - 1][1]) return id + " is slanted";
		}
		return '';
	};
	const drawing = (sheet) => JSON.stringify([sheet.parts, sheet.wires, sheet.probes || []]);

	// A wire of this length straight out of every pin of a part, with a net label at its end, named after the pin.
	const label_all = (sheet, part, length) => {
		const names = parts.pin_names(part);
		for (const [index, [x, y]] of parts.terminals(part).entries()) {
			const [dx, dy] = parts.outward(part, index);
			const end = [x + length * dx, y + length * dy];
			wire(sheet, [[x, y], end]);
			label(sheet, 'N' + names[index], end);
		}
	};
	// Something, or nothing, at every pin of a part, and other parts and wires around it. pin(index, [x, y]) is called for each pin.
	const surround = (sheet, part, random, pin = () => null) => {
		const pick = (list) => list[Math.floor(random() * list.length)];
		for (const [index, [x, y]] of parts.terminals(part).entries()) {
			const [dx, dy] = parts.outward(part, index);
			const roll = random();
			const far = 1 + Math.floor(random() * 8);
			const straight = [x + far * dx, y + far * dy];
			if (roll >= 0.1 && roll < 0.2) label(sheet, 'N' + sheet.parts.length, [x, y], pick([0, 1, 2, 3]));
			else if (roll < 0.55 && roll >= 0.2) {
				wire(sheet, [[x, y], straight]);
				if (random() < 0.7) label(sheet, 'N' + sheet.parts.length, straight);
			}
			else if (roll < 0.9 && roll >= 0.2) {
				const aside = Math.floor(random() * 13) - 6;
				const more = 1 + Math.floor(random() * 5);
				const corner = [straight[0] + aside * dy, straight[1] + aside * dx];
				const end = [corner[0] + more * dx, corner[1] + more * dy];
				wire(sheet, [[x, y], straight, corner, end]);
				if (random() < 0.7) label(sheet, 'N' + sheet.parts.length, end);
			}
			else if (roll >= 0.9) {
				const other = add(sheet, pick(["resistor", "logic_not", "logic_led", "logic_and"]), 0, 0, { rotation: Math.floor(random() * 4), flip: random() < 0.5 });
				const [at_x, at_y] = pick(parts.terminals(other));
				other.x += x - at_x;
				other.y += y - at_y;
			}
			pin(index, [x, y]);
		}
		const span = 8 + Math.floor(random() * 20);
		const place = () => Math.floor((random() * 2 - 1) * span);
		for (let count = Math.floor(random() * 6); count > 0; count--) {
			const type = pick(["resistor", "logic_and", "logic_or", "net_label", "ground", "logic_not"]);
			add(sheet, type, place(), place(), { rotation: Math.floor(random() * 4), flip: random() < 0.5, name: type === "net_label" ? 'N' + sheet.parts.length : null });
		}
		for (let count = Math.floor(random() * 5); count > 0; count--) {
			const [x, y] = [place(), place()];
			const corner = [x + Math.floor((random() * 2 - 1) * 12), y];
			wire(sheet, [[x, y], corner, [corner[0], y + Math.floor((random() * 2 - 1) * 12)]]);
		}
	};
	// A block of the project's own with these ports, { left, right, top, bottom } each a list of names, bound with an instance of it on the circuit: { project, block, instance }.
	const add_port = (block, side, name) => {
		const port = add(block, "port", 0, 4 * block.parts.length, { name: name });
		port.values.side = side;
		return port;
	};
	const with_block = (sides, orientation = {}) => {
		const project = circuit.empty();
		const block = { id: "B1", name: 'B', parts: [], wires: [], notes: [], view: null };
		for (const [side, names] of Object.entries(sides))
			for (const name of names) add_port(block, side, name);
		blocks.settle_ports(block.parts);
		project.blocks.push(block);
		blocks.bind(project.blocks);
		return { project: project, block: block, instance: add(project, blocks.type_of("B1"), 0, 0, orientation) };
	};
	// The text of a netlist with these ports, each with a resistor to ground.
	const netlist = (ports) => {
		const lines = [".subckt BOX " + ports.join(' ')];
		for (const [index, port] of ports.entries()) lines.push('R' + (index + 1) + ' ' + port + " 0 1k");
		return lines.concat([".ends"]).join('\n');
	};
	// The pins of an instance or a part that are on a net label's net, as "A:NA B:-".
	const labels_at = (sheet, part) => {
		const found = nets(sheet);
		const said = [];
		for (const name of parts.pin_names(part)) {
			const { net } = found.get(part.id + '.' + name);
			const labels = new Set();
			for (const other of sheet.parts)
				if (other.type === "net_label" && found.get(other.id + ".0").net === net) labels.add(other.name);
			said.push(name + ':' + (Array.from(labels).sort().join('+') || '-'));
		}
		return said.join(' ');
	};

	return [
		{
			id: "pins_gates",
			group: "Pins",
			title: "A gate with another number of inputs",
			about: "Each kind of gate, from every number of inputs to every other and back, eight ways round, with a net label at each pin: right at it, or at the end of a wire of 1, 2 or 6 squares. Every pin that stays is on its own net and on no other, one that comes is on none, and back at the first number the drawing is the one before. The same with two inputs tied together and fed by one wire, as unused ones are.",
			run: () => {
				const wrong = [];
				const back = [];
				let tried = 0;
				const go = (sheet, gate, to, said) => {
					const from = gate.values.inputs;
					const [before, drawn] = [nets(sheet), drawing(sheet)];
					tried++;
					const problem = circuit.revalue(sheet, gate, { inputs: to }) || wrong_after(sheet, before);
					if (problem) wrong.push(said + ": " + problem);
					const again = circuit.revalue(sheet, gate, { inputs: from });
					if (again || drawing(sheet) !== drawn) back.push(said + (again ? ": " + again : ''));
				};
				for (const type of ["logic_and", "logic_or", "logic_nand", "logic_nor", "logic_xor", "logic_xnor"])
					for (const from of counts)
						for (const to of counts) {
							if (from === to) continue;
							for (const length of type === "logic_and" ? [0, 1, 2, 6] : [6])
								for (let turn = 0; turn < (type === "logic_and" ? 8 : 1); turn++) {
									const sheet = circuit.empty();
									const gate = add(sheet, type, 0, 0, { rotation: turn % 4, flip: turn > 3, values: { inputs: from } });
									label_all(sheet, gate, length);
									go(sheet, gate, to, type + ", " + from + " to " + to + ", turned " + turn + ", wires of " + length);
								}
						}
				for (const to of [2, 3]) {
					const sheet = circuit.empty();
					const gate = add(sheet, "logic_nand", 0, 0, { values: { inputs: 4 } });
					// D is tied to C, which has the wire from the label.
					wire(sheet, [[-6, -3], [0, -3]]);
					wire(sheet, [[-6, -1], [0, -1]]);
					wire(sheet, [[-6, 1], [0, 1]]);
					wire(sheet, [[0, 1], [-2, 1], [-2, 3], [0, 3]]);
					for (const [index, name] of ['A', 'B', "TIED"].entries()) label(sheet, name, [-6, 2 * index - 3]);
					go(sheet, gate, to, "two tied inputs, 4 to " + to);
				}
				// Where everything is after it: the wires by their points, the labels by their places, and the gate's middle.
				const places = (sheet) => {
					const said = [];
					for (const { id, x, y, type, name } of sheet.parts) said.push((type === "net_label" ? name : id) + ' ' + x + ',' + y);
					for (const { points } of sheet.wires) said.push(points.join(' '));
					return said.join("; ");
				};
				const checks = [none(tried + " changes: pins on another net, joined nets, wires that are slanted", wrong), none("Back at the first number, drawings that are not the one before", back)];
				const wired = circuit.empty();
				const all = add(wired, "logic_and", 0, 0, { values: { inputs: 4 } });
				label_all(wired, all, 4);
				circuit.revalue(wired, all, { inputs: 2 });
				checks.push(same("With wires at all pins, 4 to 2: its inputs stay, and the output's label goes along", places(wired), "U1 0,-2; NA -4,-3; NB -4,-1; NC -4,1; ND -4,3; NY 10,-2; 0,-3 -4,-3; 0,-1 -4,-1; 0,1 -4,1; 0,3 -4,3; 6,-2 10,-2"));
				const alone = circuit.empty();
				const one = add(alone, "logic_and", 0, 0, { values: { inputs: 4 } });
				wire(alone, [[6, 0], [10, 0]]);
				circuit.revalue(alone, one, { inputs: 2 });
				checks.push(same("With a wire at its output alone, that stays", places(alone), "U1 0,0; 6,0 10,0"));
				const open = circuit.empty();
				const free = add(open, "logic_and", 0, 0, { values: { inputs: 4 } });
				circuit.revalue(open, free, { inputs: 2 });
				checks.push(same("With nothing at its pins, most of them stay", places(open), "U1 0,-2"));
				return checks;
			}
		},
		{
			id: "pins_random",
			group: "Pins",
			title: "Gates in random surroundings",
			about: "Seeded random boards (xorshift32, seed 20261229), 600 of them: a gate, turned at random, gets another number of inputs. No two nets are joined and none is split, a new input is on nothing but what waited for it, and where the change is refused, nothing has moved. In the version before, one board in three had joined nets.",
			run: () => {
				const random = xorshift(20261229);
				const pick = (list) => list[Math.floor(random() * list.length)];
				const [wrong, moved] = [[], []];
				let refused = 0;
				for (let board = 0; board < 600; board++) {
					const sheet = circuit.empty();
					const gate = add(sheet, pick(["logic_and", "logic_or", "logic_nand", "logic_xor"]), 0, 0, { rotation: Math.floor(random() * 4), flip: random() < 0.5, values: { inputs: pick(counts) } });
					surround(sheet, gate, random);
					let to = pick(counts);
					while (to === gate.values.inputs) to = pick(counts);
					const [before, drawn] = [nets(sheet), drawing(sheet)];
					const problem = circuit.revalue(sheet, gate, { inputs: to });
					if (problem) {
						refused++;
						if (drawing(sheet) !== drawn) moved.push("board " + board);
						continue;
					}
					const found = wrong_after(sheet, before);
					if (found) wrong.push("board " + board + ": " + found);
				}
				return [none("Boards with a wrong connection", wrong), check("Boards refused, of 600", refused <= 30, refused, "at most 30"), none("Refused, and something had moved", moved)];
			}
		},
		{
			id: "pins_no_room",
			group: "Pins",
			title: "No room for the pins",
			about: "Where a gate's new inputs would come to another gate's wired pin, to a wire that goes on or both to one wire, the change is refused, in words that name what it would join, and nothing has changed. The end of a wire is taken, and so is a net label alone. Of two equal blocks that get more ports, the one without room is named.",
			run: () => {
				const checks = [];
				const four_inputs = (title, draw, expected) => {
					const sheet = circuit.empty();
					const gate = add(sheet, "logic_and", 0, 0, { values: { inputs: 2 } });
					label_all(sheet, gate, 4);
					draw(sheet);
					const drawn = drawing(sheet);
					const problem = circuit.revalue(sheet, gate, { inputs: 4 });
					checks.push(same(title, problem === null ? labels_at(sheet, gate) : problem, expected));
					if (problem !== null) checks.push(same("and what has changed", drawing(sheet) !== drawn, false));
				};
				const no_room = (what) => "There is no room for the pins of U1: that would connect U1 to " + what + ". Make room around it first.";
				four_inputs("Another gate right below, with a wire at its upper input", (sheet) => {
					add(sheet, "logic_or", 0, 4, { values: { inputs: 2 } });
					wire(sheet, [[0, 3], [-3, 3]]);
				}, no_room("U2"));
				four_inputs("A wire that goes on through the new input's place", (sheet) => wire(sheet, [[-3, 3], [3, 3]]), no_room("W4"));
				four_inputs("A resistor's pin with a wire", (sheet) => {
					add(sheet, "resistor", -4, 3);
					wire(sheet, [[0, 3], [2, 3], [2, 9]]);
				}, no_room("R1"));
				four_inputs("A wire along both new inputs", (sheet) => wire(sheet, [[0, 3], [0, 9]]), "There is no room for the pins of U1: that would connect two pins of U1. Make room around it first.");
				four_inputs("Free places", () => null, "A:NA B:NB C:- D:- Y:NY");
				four_inputs("A wire's loose end, and a label alone", (sheet) => {
					wire(sheet, [[0, 3], [-3, 3]]);
					label(sheet, "FAR", [-3, 3]);
					label(sheet, "NEAR", [0, 5]);
				}, "A:NA B:NB C:FAR D:NEAR Y:NY");
				// The output's label would come to another one: it stays, its wire follows, and a loose end is still taken.
				const sheet = circuit.empty();
				const gate = add(sheet, "logic_and", 0, 0, { values: { inputs: 2 } });
				label_all(sheet, gate, 4);
				label(sheet, "FAR", [10, 2]);
				wire(sheet, [[0, 3], [-3, 3]]);
				label(sheet, "WAITS", [-3, 3]);
				checks.push(same("The output's label would come to another one", circuit.revalue(sheet, gate, { inputs: 4 }) || labels_at(sheet, gate), "A:NA B:NB C:WAITS D:- Y:NY"));
				checks.push(same("so it stays, and the gate goes down by 2", [sheet.parts[3].name, sheet.parts[3].x, sheet.parts[3].y, gate.y].join(' '), "NY 10 0 2"));
				// A block, and one of several that are the same: the one without room is named.
				const { project, block, instance } = with_block({ left: ['A', 'B'], right: ['Y'] });
				const other = add(project, blocks.type_of("B1"), 40, 0);
				for (const part of [instance, other]) label_all(project, part, 4);
				const [, [x, y]] = parts.terminals(other);
				wire(project, [[x - 3, y + 2], [x + 1, y + 2]]);
				wire(project, [[x - 3, y - 4], [x + 1, y - 4]]);
				for (const name of ['C', 'D']) add_port(block, "left", name);
				const wires = JSON.stringify(project.wires);
				checks.push(same("One of two equal blocks", blocks.refresh(project), "There is no room for the pins of X2: that would connect X2 to W7. Make room around it first."));
				checks.push(same("and what has changed", JSON.stringify(project.wires) !== wires, false));
				return checks;
			}
		},
		{
			id: "pins_others",
			group: "Pins",
			title: "Every other part whose values decide its pins",
			about: "Flip-flops that get inputs to set and to reset them, a bus splitter with other groups, and each other part of the library whose pins go by its values: from every choice of a value to every other, four ways round, with a net label at each pin or at the end of a wire. Each pin that keeps its name or its place is on what it was on, and one that comes is on nothing. Where a wire passes under a flip-flop's new input, the change is refused.",
			run: () => {
				const [wrong, types] = [[], []];
				let tried = 0;
				for (const [type, { terminals, values }] of Object.entries(parts.types)) {
					if (typeof terminals !== "function" || type === "spice_netlist" || parts.create(type, 0, 0, []).values.inputs) continue;
					for (const { key, choices } of values) {
						if (!choices) continue;
						for (const from of choices)
							for (const to of choices) {
								if (from.value === to.value) continue;
								for (let way = 0; way < 8; way++) {
									const sheet = circuit.empty();
									const part = add(sheet, type, 0, 0, { rotation: way % 4, values: { [key]: from.value } });
									label_all(sheet, part, way > 3 ? 3 : 0);
									const [before, count] = [nets(sheet), parts.terminals(part).length];
									const problem = circuit.revalue(sheet, part, { [key]: to.value }) || wrong_after(sheet, before);
									if (problem) wrong.push(type + ", " + key + ' ' + from.value + " to " + to.value + ", turned " + way + ": " + problem);
									if (parts.terminals(part).length !== count && !types.includes(type)) types.push(type);
									tried++;
								}
							}
					}
				}
				const sheet = circuit.empty();
				const flipflop = add(sheet, "logic_d_flipflop", 0, 0);
				label_all(sheet, flipflop, 3);
				wire(sheet, [[-2, 4], [9, 4]]);
				const drawn = drawing(sheet);
				const answer = circuit.revalue(sheet, flipflop, { controls: "reset" });
				return [
					none(tried + " changes: pins on another net, joined nets", wrong), same("Parts that get more pins or fewer", types.join(", "), "logic_d_flipflop, logic_jk_flipflop, bus_splitter"),
					same("A wire under the new input", answer, "There is no room for the pins of U1: that would connect U1 to W5. Make room around it first."), same("and what has changed", drawing(sheet) !== drawn, false)
				];
			}
		},
		{
			id: "pins_replaced",
			group: "Pins",
			title: "A part in another one's place",
			about: "Each part whose values decide its pins, with each choice of each value, is replaced by each type that its panel offers for it, eight ways round, with a net label at the end of a wire from each pin. Every pin of the new part is on what was at that place, and so a gate has as many inputs as the one before it. Its other values are its own defaults, and on a breadboard it takes the holes. A flip-flop with inputs to set and to reset it is offered nothing, as no other type has those.",
			run: () => {
				const library = lookup("Library");
				// The net labels at a part's pins, in the order of its pins, whatever those are called.
				const by_place = (sheet, part) => {
					const said = [];
					for (const pin of labels_at(sheet, part).split(' ')) said.push(pin.slice(pin.indexOf(':') + 1));
					return said.join(' ');
				};
				const wrong = [];
				let tried = 0;
				for (const [type, { terminals, values }] of Object.entries(parts.types)) {
					if (typeof terminals !== "function" || type === "spice_netlist") continue;
					for (const { key, choices } of values)
						for (const { value } of choices || [])
							for (const other of library.replacements(library.sample(type, { [key]: value }))) {
								const sheet = circuit.empty();
								const part = add(sheet, type, 0, 0, { rotation: tried % 4, flip: tried % 8 > 3, values: { [key]: value } });
								label_all(sheet, part, 3);
								const before = by_place(sheet, part);
								sheet.parts[0] = library.replacement(part, other, sheet.parts);
								const after = by_place(sheet, sheet.parts[0]);
								if (after !== before) wrong.push(type + ", " + key + ' ' + value + ", by " + other + ": " + before + " is " + after);
								tried++;
							}
				}
				const offered = (type, values) => library.replacements(library.sample(type, values)).join(", ") || "nothing";
				const gate = Object.assign(library.sample("logic_and", { inputs: 4, supply: "+3V3" }), { place: { x: 5, y: 20, rotation: 0, leads: [[1, 1], [2, 1], [3, 1], null, [5, 1]] } });
				const nor = library.replacement(gate, "logic_nor", [gate]);
				return [
					none(tried + " parts replaced: pins on another net", wrong), check("How many that is", tried > 100, tried, "over 100"),
					same("The values of a NOR gate in the place of an AND gate with 4 inputs on +3V3", JSON.stringify(nor.values), JSON.stringify(library.sample("logic_nor", { inputs: 4 }).values)), same("Its holes", JSON.stringify(nor.place), JSON.stringify(gate.place)),
					same("Offered for a D flip-flop", offered("logic_d_flipflop", {}), "logic_sr_latch, logic_d_latch"), same("With inputs to set and to reset it", offered("logic_d_flipflop", { controls: "pins" }), "nothing")
				];
			}
		},
		{
			id: "pins_netlists",
			group: "Pins",
			title: "A SPICE netlist with other pins",
			about: "A netlist's text gets from every number of pins from 1 to 8 to every other, at its end or its start, two ways round, with a net label at each pin or at the end of a wire. The first half of the pins is at the left and the others are at the right, so many change sides. Each that stays is on its own net. A text that cannot be read has no pins, and once it can be read again, every pin is on what it was on, whatever else is there.",
			run: () => {
				const names = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"];
				const wrong = [];
				let [tried, refused] = [0, 0];
				for (let from = 1; from <= names.length; from++)
					for (let to = 1; to <= names.length; to++) {
						if (from === to) continue;
						for (let way = 0; way < 8; way++) {
							const [at_end, rotation, length] = [way % 2 === 0, (way >> 1) % 2, way > 3 ? 6 : 0];
							const ports = (count) => at_end ? names.slice(0, count) : names.slice(names.length - count);
							const sheet = circuit.empty();
							const part = add(sheet, "spice_netlist", 0, 0, { rotation: rotation, values: { netlist: netlist(ports(from)) } });
							label_all(sheet, part, length);
							const before = nets(sheet);
							tried++;
							if (circuit.revalue(sheet, part, { netlist: netlist(ports(to)) })) {
								refused++;
								continue;
							}
							const found = wrong_after(sheet, before);
							if (found) wrong.push(from + " to " + to + (at_end ? " at the end" : " at the start") + ", turned " + rotation + ": " + found);
						}
					}
				const sheet = circuit.empty();
				const part = add(sheet, "spice_netlist", 0, 0, { values: { netlist: netlist(["IN", "OUT", "GND"]) } });
				label_all(sheet, part, 5);
				// Pins that have a part's pin and a wire.
				for (const [x, y] of parts.terminals(part)) {
					const resistor = add(sheet, "resistor", 0, 0, { rotation: 1 });
					const [[at_x, at_y]] = parts.terminals(resistor);
					resistor.x += x - at_x;
					resistor.y += y - at_y;
				}
				const [there, drawn] = [labels_at(sheet, part), drawing(sheet)];
				circuit.revalue(sheet, part, { netlist: "* nothing that can be read" });
				const pins = parts.pin_names(part).length;
				const again = circuit.revalue(sheet, part, { netlist: netlist(["IN", "OUT", "GND"]) });
				// A pin with another name where it was: what is on it stays, a current probe too.
				const renamed = circuit.empty();
				const amplifier = add(renamed, "spice_netlist", 0, 0, { values: { netlist: netlist(["IN", "OUT", "GND"]) } });
				label_all(renamed, amplifier, 5);
				renamed.probes = [{ id: "PR1", kind: "current", part: amplifier.id, terminal: 2 }];
				const load = add(renamed, "resistor", 0, 0);
				const [[at_x, at_y], [out_x, out_y]] = [parts.terminals(load)[0], parts.terminals(amplifier)[1]];
				load.x += out_x - at_x;
				load.y += out_y - at_y;
				const refused_name = circuit.revalue(renamed, amplifier, { netlist: netlist(["IN", "VOUT", "GND"]) });
				return [
					same("A pin with another name", refused_name || labels_at(renamed, amplifier) + ", probe on " + parts.pin_names(amplifier)[renamed.probes.length ? renamed.probes[0].terminal - 1 : 9], "IN:NIN VOUT:NOUT GND:NGND, probe on VOUT"),
					none(tried + " changes: pins on another net, joined nets", wrong), same("Refused", refused, 0),
					same("Pins of a text that cannot be read", pins, 0), same("Read again", again || labels_at(sheet, part), there), same("and the drawing is the one before", drawing(sheet) === drawn, true)
				];
			}
		},
		{
			id: "pins_blocks",
			group: "Pins",
			title: "Blocks in random surroundings",
			about: "Seeded random boards (xorshift32, seed 20261230), 400 of them: a block, turned at random, gets one to four more ports, loses one, or one gets another place or side. No two nets outside are joined and none is split, and a new pin is on nothing but what waited for it. The voltage probes stay on their nets and the current probes on their pins. Where there is no room, nothing outside has moved.",
			run: () => {
				const random = xorshift(20261230);
				const pick = (list) => list[Math.floor(random() * list.length)];
				const sides = ["left", "right", "top", "bottom"];
				const [wrong, moved, voltage, current] = [[], [], [], []];
				let refused = 0;
				for (let board = 0; board < 400; board++) {
					const ports = { left: [], right: [], top: [], bottom: [] };
					for (let count = 2 + Math.floor(random() * 6), index = 0; index < count; index++) ports[pick(sides)].push('P' + index);
					const { project, block, instance } = with_block(ports, { rotation: Math.floor(random() * 4), flip: random() < 0.5 });
					const names = parts.pin_names(instance);
					surround(project, instance, random, (index, [x, y]) => {
						if (random() < 0.4) project.probes.push({ id: "PR" + (project.probes.length + 1), x: x, y: y });
						if (random() < 0.4) project.probes.push({ id: "PR" + (project.probes.length + 1), kind: "current", part: instance.id, terminal: index + 1, pin: names[index] });
					});
					// The names on the net at a voltage probe, but for the pin that goes.
					const at_probe = ({ x, y }, gone) => {
						const [found, there] = [nets(project), new Set()];
						let net = null;
						for (const { id, points } of project.wires)
							for (let index = 1; index < points.length; index++)
								if (circuit.on_segment([x, y], points[index - 1], points[index])) net = found.get(id).net;
						for (const pin of found.values()) {
							if (!pin.part) continue;
							const [at_x, at_y] = parts.terminals(pin.part)[pin.index];
							if (at_x === x && at_y === y) net = pin.net;
						}
						for (const [name, pin] of found)
							if (pin.net === net && name !== gone) there.add(name);
						return there;
					};
					const change = Math.floor(random() * 4);
					const gone = change === 1 ? pick(block.parts) : null;
					const gone_name = gone && instance.id + '.' + gone.name;
					const on = new Map();
					for (const probe of project.probes)
						if (!probe.kind) on.set(probe.id, at_probe(probe, gone_name));
					const [before, wires] = [nets(project), JSON.stringify(project.wires)];
					if (change === 0)
						for (let count = 1 + Math.floor(random() * 4); count > 0; count--) add_port(block, pick(sides), "NEW" + count);
					else if (change === 1) block.parts.splice(block.parts.indexOf(gone), 1);
					else if (change === 2) pick(block.parts).values.slot = 1 + Math.floor(random() * 5);
					else Object.assign(pick(block.parts).values, { side: pick(sides), slot: 0 });
					if (blocks.refresh(project)) {
						refused++;
						if (JSON.stringify(project.wires) !== wires || instance.x || instance.y) moved.push("board " + board);
						continue;
					}
					if (gone) before.delete(gone_name);
					const found = wrong_after(project, before);
					if (found) wrong.push("board " + board + ": " + found);
					for (const probe of project.probes) {
						if (probe.kind && parts.pin_names(instance)[probe.terminal - 1] !== probe.pin) current.push("board " + board + ", " + probe.id);
						if (probe.kind) continue;
						// What was there, if it still is anywhere, and nothing that was elsewhere. A wire as short as nothing is gone.
						const [there, now, after] = [on.get(probe.id), at_probe(probe, null), nets(project)];
						let [kept, found_again] = [0, 0];
						for (const name of there) {
							if (after.has(name)) kept++;
							if (now.has(name)) found_again++;
						}
						let strange = false;
						for (const name of now)
							if (before.has(name) && !there.has(name)) strange = true;
						if (strange || (kept && !found_again)) voltage.push("board " + board + ", " + probe.id);
					}
				}
				return [
					none("Boards with a wrong connection", wrong), none("Voltage probes on another net", voltage), none("Current probes on another pin", current),
					check("Boards refused, of 400", refused <= 12, refused, "at most 12"), none("Refused, and something had moved", moved)
				];
			}
		},
		{
			id: "pins_change_places",
			group: "Pins",
			title: "Pins that change places",
			about: "Each port of a block with four at its left goes to every other place there, with a label right at each pin, a label at the end of a wire, a resistor to the supply, or wires that go on to another part. What hangs on a pin alone goes along with it: the labels change places as the pins do, and no wire gets a corner. As the box gets higher, a label at its bottom goes along, and so does a wire between two pins there. A pin that goes to another side leaves its label.",
			run: () => {
				const checks = [];
				const wrong = [];
				const bent = [];
				const ports = ['A', 'B', 'C', 'D'];
				for (const length of [0, 1, 6])
					for (const name of ports)
						for (let slot = 1; slot <= ports.length; slot++) {
							const { project, block, instance } = with_block({ left: ports, right: ['Y'] });
							label_all(project, instance, length);
							const before = nets(project);
							for (const port of block.parts)
								if (port.name === name) port.values.slot = slot;
							const problem = blocks.refresh(project) || wrong_after(project, before);
							const said = name + " to place " + slot + ", wires of " + length;
							if (problem) wrong.push(said + ": " + problem);
							for (const { points } of project.wires)
								if (points.length > 2) bent.push(said);
						}
				checks.push(none("Pins on another net, joined nets", wrong), none("Wires with a corner", bent));
				// Wires that go on to another part have to cross.
				const { project, block, instance } = with_block({ left: ports, right: ['Y'] });
				const far = add(project, "spice_netlist", -30, 0, { values: { netlist: netlist(["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"]) } });
				const right = parts.terminals(far).slice(4);
				for (const [index, [x, y]] of parts.terminals(instance).slice(0, 4).entries()) {
					const middle = -12 + 2 * index;
					wire(project, [[x, y], [middle, y], [middle, right[index][1]], right[index]]);
				}
				const before = nets(project);
				block.parts[0].values.slot = 3;
				const problem = blocks.refresh(project);
				checks.push(same("Wires that go on to another part", problem || wrong_after(project, before) || "as before", "as before"));
				// A ground symbol under the box.
				const grown = with_block({ left: ['A', 'B'], bottom: ["GND"] });
				label_all(grown.project, grown.instance, 0);
				const [, , ground] = parts.terminals(grown.instance);
				add_port(grown.block, "left", 'C');
				add_port(grown.block, "left", 'D');
				checks.push(same("Two more pins at the left", blocks.refresh(grown.project) || labels_at(grown.project, grown.instance), "A:NA B:NB GND:NGND C:- D:-"));
				checks.push(check("and the label at the bottom went along", parts.terminals(grown.instance)[2][1] > ground[1] && grown.project.wires.length === 0, grown.project.wires.length + " wires", "0 wires"));
				// Two pins under the box, joined by a wire around the corner: both move down by as much.
				const joined = with_block({ left: ['A', 'B'], bottom: ["G1", "G2"], right: ['Y'] });
				const [a, b, [x1, y1], [x2, y2], y] = parts.terminals(joined.instance);
				for (const [name, at] of [['A', a], ['B', b], ['Y', y]]) label(joined.project, name, at);
				wire(joined.project, [[x1, y1], [x1, y1 + 2], [x2, y2 + 2], [x2, y2]]);
				for (const name of ['C', 'D']) add_port(joined.block, "left", name);
				blocks.refresh(joined.project);
				const [, , [, now_y]] = parts.terminals(joined.instance);
				checks.push(check("A wire between two pins at the bottom goes along whole", now_y > y1, now_y - y1, "more than 0"), same("and is as it was, lower", JSON.stringify(joined.project.wires), JSON.stringify([{ id: "W1", points: [[x1, now_y], [x1, now_y + 2], [x2, now_y + 2], [x2, now_y]] }])));
				// Two pins joined by a wire, of which one gets another place: the wire has one end at each still.
				const tied = with_block({ left: ports, right: ['Y'] });
				const [pin_a, pin_b, pin_c, pin_d, pin_y] = parts.terminals(tied.instance);
				wire(tied.project, [pin_a, [pin_a[0] - 2, pin_a[1]], [pin_b[0] - 2, pin_b[1]], pin_b]);
				for (const [name, at] of [['C', pin_c], ['D', pin_d], ['Y', pin_y]]) label(tied.project, name, at);
				const together = nets(tied.project);
				tied.block.parts[1].values.slot = 4;
				checks.push(same("Two pins joined by a wire, one of which goes to the lowest place", blocks.refresh(tied.project) || wrong_after(tied.project, together) || tied.project.wires.length, 1));
				// A pin that goes to another side: its label stays, and its wire goes around the box.
				const turned = with_block({ left: ['A', 'B'], right: ['Y'] });
				label_all(turned.project, turned.instance, 4);
				turned.block.parts[0].values.side = "top";
				const label_a = [turned.project.parts[1].x, turned.project.parts[1].y].join();
				checks.push(same("A pin that goes to the top", blocks.refresh(turned.project) || labels_at(turned.project, turned.instance), "A:NA B:NB Y:NY"), same("and its label stays", [turned.project.parts[1].x, turned.project.parts[1].y].join(), label_a));
				return checks;
			}
		},
		{
			id: "pins_examples",
			group: "Pins",
			title: "Gates and blocks in the examples",
			about: "In every example, up to three gates of each sheet get every other number of inputs, and the first blocks one more pin on each side and another order of their first pins: no two nets are joined, none is split, and what is refused leaves the drawing as it was.",
			run: () => {
				const [wrong, moved] = [[], []];
				let [gates, gates_refused, changes, changes_refused] = [0, 0, 0, 0];
				for (const { id } of circuit.examples) {
					const text = JSON.stringify(circuit.example(id));
					const example = JSON.parse(text);
					blocks.bind(example.blocks);
					for (const sheet of [example].concat(example.blocks)) {
						const drawn = JSON.stringify({ parts: sheet.parts, wires: sheet.wires });
						const found = [];
						for (const part of sheet.parts)
							if (/^logic_(and|or|nand|nor|xor|xnor)$/.test(part.type) && found.length < 3) found.push(part);
						for (const { id: gate, values } of found)
							for (const to of counts) {
								if (to === values.inputs) continue;
								const copy = JSON.parse(drawn);
								let part = null;
								for (const one of copy.parts)
									if (one.id === gate) part = one;
								const before = nets(copy);
								gates++;
								if (circuit.revalue(copy, part, { inputs: to })) {
									gates_refused++;
									if (JSON.stringify(copy) !== drawn) moved.push(id + ' ' + gate);
									continue;
								}
								const problem = wrong_after(copy, before);
								if (problem) wrong.push(id + ", " + gate + " to " + to + ": " + problem);
							}
					}
					const used = [];
					for (const block of example.blocks)
						for (const part of example.parts)
							if (part.type === blocks.type_of(block.id) && !used.includes(block.id) && used.length < 3) used.push(block.id);
					for (const block_id of used)
						for (const change of ["left", "right", "top", "bottom", "order"]) {
							const project = JSON.parse(text);
							blocks.bind(project.blocks);
							const block = blocks.find(project, block_id);
							const before = nets(project);
							const ports = [];
							for (const part of block.parts)
								if (part.type === "port") ports.push(part);
							if (change === "order") ports[0].values.slot += 1;
							else add_port(block, change, "NEW");
							changes++;
							if (blocks.refresh(project)) {
								changes_refused++;
								continue;
							}
							const problem = wrong_after(project, before);
							if (problem) wrong.push(id + ", " + block.name + ", " + change + ": " + problem);
						}
				}
				return [
					none(gates + " changes of gates and " + changes + " of blocks: wrong connections", wrong), none("Refused, and something had moved", moved),
					check("Gates refused", gates_refused < 0.2 * gates, Math.round(100 * gates_refused / gates) + " %", "less than 20 %"), check("Blocks refused", changes_refused < 0.05 * changes, changes_refused, "less than 5 %")
				];
			}
		},
		{
			id: "pins_kept",
			group: "Pins",
			title: "Probes and leads stay with their pins",
			about: "A voltage probe on a gate's output goes with it, its second point too, one on a wire that stays does not move, and a current probe on a pin that goes is gone. On a breadboard each lead of a block that loses its second port keeps its hole, and the lead of a new one waits for its own. On a block's sheet it is the same, for the probes there alone, and a block that grows takes its probes along wherever it is.",
			run: () => {
				const checks = [];
				const sheet = circuit.empty();
				const gate = add(sheet, "logic_and", 0, 0, { values: { inputs: 4 } });
				label_all(sheet, gate, 6);
				const [, , , , [x, y]] = parts.terminals(gate);
				sheet.probes = [
					{ id: "PR1", x: x, y: y, reference: [-6, -3] }, { id: "PR2", x: -6, y: -1, reference: [x, y] }, { id: "PR3", x: -3, y: -3 },
					{ id: "PR4", kind: "current", part: gate.id, terminal: 5 }, { id: "PR5", kind: "current", part: gate.id, terminal: 4 }, { id: "PR6", kind: "current", part: gate.id, terminal: 1 }
				];
				circuit.revalue(sheet, gate, { inputs: 2 });
				const [, , [now_x, now_y]] = parts.terminals(gate);
				const said = [];
				for (const probe of sheet.probes) said.push(probe.id + ' ' + (probe.kind ? parts.pin_names(gate)[probe.terminal - 1] : probe.x + ',' + probe.y + (probe.reference ? " from " + probe.reference : '')));
				checks.push(same("The output moved", now_y !== y, true));
				checks.push(same("Probes on a gate that goes from 4 inputs to 2", said.join("; "), "PR1 " + now_x + ',' + now_y + " from -6,-3; PR2 -6,-1 from " + now_x + ',' + now_y + "; PR3 -3,-3; PR4 Y; PR6 A"));
				// The output's wire goes on to a resistor: with a branch and a clear way, around a corner with something in its way, and down to where the output comes.
				for (const [said, wires, resistor, expected] of [
					["With a wire that goes on, and a branch: the probe is still on it", [[[6, 0], [16, 0]], [[9, 0], [9, 6]]], [16, 0], "6,0, 2 wires"],
					["With a wire that has to go another way: the probe goes to the pin", [[[6, 0], [7, 0], [7, -6], [16, -6]], [[5, 1], [6, 1]]], [16, -6], "6,2, 2 wires"],
					["With a wire that ends where the output comes: it is gone", [[[6, 0], [6, 2]]], [6, 2], "6,2, 0 wires"]
				]) {
					const board = circuit.empty();
					const one = add(board, "logic_and", 0, 0, { values: { inputs: 2 } });
					label(board, 'A', [0, -1]);
					label(board, 'B', [0, 1]);
					add(board, "resistor", resistor[0], resistor[1]);
					for (const points of wires) wire(board, points);
					board.probes = [{ id: "PR1", x: 6, y: 0 }];
					const before = nets(board);
					const problem = circuit.revalue(board, one, { inputs: 4 }) || wrong_after(board, before);
					checks.push(same(said, problem || [board.probes[0].x, board.probes[0].y].join() + ", " + board.wires.length + " wires", expected));
				}
				const { project, block, instance } = with_block({ left: ["P1", "P2", "P3", "P4"] });
				instance.place = { x: 0, y: 0, rotation: 0, leads: [[1, 1], [2, 1], [3, 1], [4, 1]] };
				project.probes = [{ id: "PR1", kind: "current", part: instance.id, terminal: 4 }, { id: "PR2", kind: "current", part: instance.id, terminal: 2 }];
				const leads = () => {
					const holes = [];
					for (const [index, name] of packages.of(instance).names.entries()) holes.push(name + ' ' + JSON.stringify(instance.place.leads[index]));
					return holes.join("; ");
				};
				const names = packages.of(instance).names.slice();
				block.parts.splice(1, 1);
				blocks.refresh(project);
				checks.push(same("Leads of a block that lost its second port", leads(), names[0] + " [1,1]; " + names[2] + " [3,1]; " + names[3] + " [4,1]"));
				checks.push(same("Its current probes", JSON.stringify(project.probes), JSON.stringify([{ id: "PR1", kind: "current", part: instance.id, terminal: 3 }])));
				add_port(block, "left", "P5");
				blocks.refresh(project);
				checks.push(same("and one more port", leads(), names[0] + " [1,1]; " + names[2] + " [3,1]; " + names[3] + " [4,1]; " + packages.of(instance).names[3] + " null"));
				// A gate on a block's sheet, whose probes are in the circuit's list, with the path to it. The circuit has a gate of the same name, and a probe at the same place.
				const inside = with_block({ left: ['A'] });
				const own = add(inside.block, "logic_and", 40, 0, { values: { inputs: 4 } });
				const outer = add(inside.project, "logic_and", 40, 0, { values: { inputs: 4 } });
				for (const [on, one] of [[inside.block, own], [inside.project, outer]]) label_all(on, one, 6);
				const [out_x, out_y] = parts.terminals(own)[4];
				inside.project.probes = [
					{ id: "PR1", path: "X1", x: out_x, y: out_y }, { id: "PR2", x: out_x, y: out_y }, { id: "PR3", kind: "current", path: "X1", part: own.id, terminal: 5 }, { id: "PR4", kind: "current", part: outer.id, terminal: 5 },
					{ id: "PR5", kind: "current", path: "X1", part: own.id, terminal: 3 }
				];
				circuit.revalue(blocks.sheet(inside.project, "X1"), own, { inputs: 2 });
				const [in_x, in_y] = parts.terminals(own)[2];
				const there = [];
				for (const probe of inside.project.probes) there.push(probe.id + ' ' + (probe.kind ? probe.terminal : probe.x + ',' + probe.y));
				checks.push(same("Probes on a gate inside a block, and on one like it outside", [own.id === outer.id, there.join("; ")].join(", "), "true, PR1 " + in_x + ',' + in_y + "; PR2 " + out_x + ',' + out_y + "; PR3 3; PR4 5"));
				circuit.revalue(inside.project, outer, { inputs: 2 });
				const [inner_probe, outer_probe] = inside.project.probes;
				checks.push(same("Then on the one outside", [inner_probe.x, inner_probe.y, outer_probe.x, outer_probe.y, inside.project.probes[2].terminal, inside.project.probes[3].terminal].join(), [in_x, in_y, in_x, in_y, 3, 3].join()));
				// Its ports in another order have the same places, and the probes stay with them.
				const swapped = with_block({ left: ['A', 'B'], right: ['Y'] });
				swapped.project.probes = [{ id: "PR1", kind: "current", part: swapped.instance.id, terminal: 1 }, { id: "PR2", kind: "current", part: swapped.instance.id, terminal: 3 }];
				swapped.block.parts.reverse();
				blocks.refresh(swapped.project);
				checks.push(same("A block's ports in another order: its pins, and the probes on A and Y", [parts.pin_names(swapped.instance).join(' '), swapped.project.probes[0].terminal, swapped.project.probes[1].terminal].join(", "), "Y B A, 3, 1"));
				// A block inside a block gets two more ports: its box grows there and on the circuit, and each place has its own probe.
				const nested = with_block({ left: ['A', 'B'], bottom: ["GND"] });
				const middle = { id: "B2", name: "Middle", parts: [], wires: [], notes: [], view: null };
				nested.project.blocks.push(middle);
				blocks.bind(nested.project.blocks);
				const [deep, whole] = [add(middle, blocks.type_of("B1"), 20, 20), add(nested.project, blocks.type_of("B2"), 40, 0)];
				label_all(middle, deep, 3);
				label_all(nested.project, nested.instance, 3);
				const pin = (part) => parts.terminals(part)[2].join();
				const [[deep_x, deep_y], [near_x, near_y]] = [parts.terminals(deep)[2], parts.terminals(nested.instance)[2]];
				nested.project.probes = [{ id: "PR1", path: whole.id, x: deep_x, y: deep_y }, { id: "PR2", x: near_x, y: near_y }];
				const labelled = [labels_at(middle, deep), labels_at(nested.project, nested.instance)];
				for (const name of ['C', 'D']) add_port(nested.block, "left", name);
				const answer = blocks.refresh(nested.project);
				const [first, second] = nested.project.probes;
				checks.push(same("A block that grows inside another", answer || labels_at(middle, deep), labelled[0] + " C:- D:-"), same("and on the circuit", labels_at(nested.project, nested.instance), labelled[1] + " C:- D:-"));
				checks.push(same("and the probes on its lowest pin", [first.x + ',' + first.y, second.x + ',' + second.y, first.y > deep_y].join("; "), [pin(deep), pin(nested.instance), true].join("; ")));
				return checks;
			}
		},
		{
			id: "pins_scripts",
			group: "Pins",
			title: "A script that changes the pins",
			about: "lab.set gives a wired gate more inputs: those it had stay on their nets, the new ones are open. Where there is no room it says so and nothing has changed, and what would give a part inside one block other pins is refused, as its wires are the block's.",
			run: () => {
				const Lab = lookup("Lab");
				const checks = [];
				const lab = new Lab("gate");
				lab.add("logic_input", "IN1", ['a']).add("logic_input", "IN2", ['b']).add("and", "U1", ['a', 'b', 'y']);
				const document = lab.document || lab.project;
				const gate = () => {
					for (const part of document.parts)
						if (part.id === "U1") return part;
					return null;
				};
				lab.set("U1", { inputs: 4 });
				checks.push(same("A gate of two inputs with four", labels_at(document, gate()), "A:a B:b C:- D:- Y:y"));
				// The next two would come to a resistor with a wire.
				const [, , , [x, y]] = parts.terminals(gate());
				const resistor = add(document, "resistor", 0, 0);
				const [, [at_x, at_y]] = parts.terminals(resistor);
				resistor.x += x - at_x;
				resistor.y += y + 2 - at_y;
				wire(document, [[x, y + 2], [x + 2, y + 2]]);
				const crowded = drawing(document);
				let said = "nothing";
				try {
					lab.set("U1", { inputs: 8 });
				}
				catch (error) {
					said = error.message;
				}
				checks.push(same("With no room", said, "There is no room for the pins of U1: that would connect U1 to R1. Make room around it first."));
				checks.push(same("and what has changed", drawing(document) !== crowded, false));
				// A gate inside a block: its inputs are the block's own.
				said = "nothing";
				const whole = new Lab("block");
				whole.add("Half adder", "X1", ['a', 'b', 's', 'c']);
				const inner = [];
				for (const part of blocks.find(whole.project, blocks.id_of(whole.project.parts[0].type)).parts)
					if (part.values.inputs) inner.push(part.id);
				try {
					whole.set("X1", { [inner[0] + ".inputs"]: 4 });
				}
				catch (error) {
					said = error.message;
				}
				checks.push(same("Inside one block", said, "X1." + inner[0] + ".inputs gives " + inner[0] + " other pins, so it is the block's, as its wires are: set it on the block's own sheet."));
				return checks;
			}
		}
	];
}

// Marsaglia's xorshift32: a seeded generator of numbers in [0, 1), so a run repeats exactly.
function xorshift(seed) {
	let state = seed >>> 0 || 1;
	return () => {
		state ^= state << 13;
		state >>>= 0;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		return state / 4294967296;
	};
}

module.exports = { tests: tests };
