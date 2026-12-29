/*
	circuit_simulator: tests of blocks, circuits inside a circuit (roadmap step 6.1), run by run.js in Node.

	A circuit built from blocks must be simulated exactly like the same circuit drawn flat. The flat twin is made here,
	without Blocks.flatten: every part of every instance on one sheet, X1.R2 as X1_R2, and each pin joined to its port by
	two net labels of one name. The two netlists must be the same, element for element and node for node, and so every
	voltage at every instant, bit for bit.
	- Making a block from a selection keeps every connection: random selections of every example, before and after.
	- What a selection's cut nets become: names, directions, sides, and what is refused.
	- Overrides, the names of nets, probes and readings inside an instance, and the currents into its pins; and an instance that gets a block of its own.
	- Pins that keep their places, and wires that follow the ones that move.
	- Files: a round trip, what is repaired, and copying a block to another project with its definition.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const engine_class = lookup("Engine");
	const topology = lookup("Topology");
	const clipboard = lookup("Clipboard");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, limit) => check(label, value === limit, String(value), String(limit));
	const near = (label, value, target, bound, unit) => ({ label: label, value: Math.abs(value - target), limit: bound, unit: unit, passed: Math.abs(value - target) <= bound });
	const says = (label, text, words) => check(label, String(text).includes(words), String(text).includes(words) ? "said" : String(text), words);
	const at_most = (label, value, bound, unit) => ({ label: label, value: value, limit: bound, unit: unit, passed: value <= bound });
	const copy = (value) => JSON.parse(JSON.stringify(value));

	// A part on a sheet; more: its name, values (over the type's), overrides.
	const add = (sheet, type, x, y, rotation = 0, more = {}) => {
		const part = parts.create(type, x, y, sheet.parts);
		part.rotation = rotation;
		if (more.name) part.name = more.name;
		if (more.overrides) part.overrides = more.overrides;
		Object.assign(part.values, more.values || {});
		sheet.parts.push(part);
		return part;
	};
	const wire = (sheet, ...points) => sheet.wires.push({ id: 'W' + (sheet.wires.length + 1), points: points });
	// A port on a sheet, its tag to the left for an input, to the right for an output, up for a supply and down for ground.
	const port = (sheet, name, direction, x, y) => add(sheet, "port", x, y, { input: 2, output: 0, both: 0, power: 3, ground: 1 }[direction], { name: name, values: { direction: direction } });
	// A definition in a project, drawn by draw(sheet), and its type.
	const define = (project, id, name, draw) => {
		const block = { id: id, name: name, parts: [], wires: [], notes: [] };
		project.blocks.push(block);
		draw(block);
		blocks.settle_ports(block.parts);
		blocks.bind(project.blocks);
		return blocks.type_of(id);
	};
	// The point of an instance's pin, by its name.
	const pin = (part, name) => parts.terminals(part)[parts.pin_names(part).indexOf(name)];
	// Two points of a sheet joined by net labels of one name.
	const join = (sheet, name, ...points) => {
		for (const [x, y] of points) add(sheet, "net_label", x, y, 0, { name: name });
	};

	// The flat twin of a project (see the header).
	const twin = (project) => {
		const flat = circuit.empty();
		flat.settings = copy(project.settings);
		let sheets = 0;
		const lay = (sheet, path, given) => {
			const shift = 1000 * sheets++;
			for (const part of sheet.parts) {
				const id = blocks.id_of(part.type);
				if (id === null) {
					if (part.type === "port") {
						// The pin's other label is on the instance (below).
						flat.parts.push({ id: "PIN" + flat.parts.length, type: "net_label", x: part.x + shift, y: part.y, rotation: 0, name: "pin_" + path + part.name, values: {} });
						continue;
					}
					const own = copy(part);
					own.id = path + part.id;
					own.x += shift;
					if (own.type === "net_label" && path) own.name = path + part.name;
					for (const [key, value] of Object.entries(given))
						if (key.startsWith(part.id + '.')) own.values[key.slice(part.id.length + 1)] = value;
					flat.parts.push(own);
					continue;
				}
				let inner = null;
				for (const block of project.blocks) {
					if (block.id !== id) continue;
					inner = block;
					break;
				}
				const names = parts.pin_names(part);
				for (const [index, [x, y]] of parts.terminals(part).entries()) flat.parts.push({ id: "PIN" + flat.parts.length, type: "net_label", x: x + shift, y: y, rotation: 0, name: "pin_" + path + part.id + '_' + names[index], values: {} });
				// What is given from outside wins over the instance's own.
				const passed = Object.assign({}, part.overrides);
				for (const [key, value] of Object.entries(given))
					if (key.startsWith(part.id + '.')) passed[key.slice(part.id.length + 1)] = value;
				lay(inner, path + part.id + '_', passed);
			}
			for (const line of sheet.wires) {
				const points = [];
				for (const [x, y] of line.points) points.push([x + shift, y]);
				flat.wires.push({ id: 'W' + (flat.wires.length + 1), points: points });
			}
		};
		lay(project, '', {});
		return flat;
	};
	// A netlist as text, with the ids of the twin.
	const netlist_text = (netlist) => JSON.stringify(netlist).replace(/\bX(\d+)\./g, "X$1_").replace(/_X(\d+)\./g, "_X$1_");
	/*
		A project and its twin, solved side by side from rest to stop: { errors, equal, nodes, steps, most, changed }: whether
		the netlists are the same, the largest difference of a node's voltage at rest and at every one of 400 instants, and how
		much the voltages moved in all, so that a circuit that does nothing is noticed.
	*/
	const compare = (project, step, stop) => {
		const flat = twin(project);
		const compiled = [circuit.compile(project), circuit.compile(flat)];
		const texts = [];
		const engines = [];
		const errors = [];
		for (const one of compiled) {
			texts.push(netlist_text(one.netlist));
			for (const error of topology.check(one.netlist).errors) errors.push(error.message);
			const engine = new engine_class(one.netlist, project.settings.options);
			engine.operating_point();
			engine.start_transient(step);
			engines.push(engine);
		}
		const count = compiled[0].netlist.node_count;
		let most = 0;
		let changed = 0;
		const first = [];
		for (let node = 0; node < count; node++) first.push(engines[0].voltage(node));
		for (let instant = 0; instant <= 400; instant++) {
			if (instant)
				for (const engine of engines) engine.advance(stop * instant / 400);
			for (let node = 0; node < count; node++) {
				most = Math.max(most, Math.abs(engines[0].voltage(node) - engines[1].voltage(node)));
				changed = Math.max(changed, Math.abs(engines[0].voltage(node) - first[node]));
			}
		}
		return { errors: errors, equal: texts[0] === texts[1], nodes: count, elements: compiled[0].netlist.elements.length, most: most, changed: changed };
	};
	const compared = (label, project, step, stop) => {
		const result = compare(project, step, stop);
		return [
			check(label + ": the netlists", result.equal && !result.errors.length, result.errors.length ? result.errors[0] : result.equal ? "the same " + result.elements + " elements and " + result.nodes + " nodes" : "different", "the same"),
			{ label: label + ": largest difference of a voltage", value: result.most, limit: 0, unit: "volt", passed: result.most === 0 },
			check(label + ": it does something", result.changed > 0.5, result.changed.toFixed(2) + " V of change", "more than 0.5 V")
		];
	};

	// A low-pass: IN through R1 to OUT, C1 from OUT to GND.
	const low_pass = (sheet) => {
		port(sheet, "IN", "input", 0, 0);
		add(sheet, "resistor", 0, 0, 0, { values: { resistance: 1000 } });
		add(sheet, "capacitor", 6, 0, 1, { values: { capacitance: 1e-7 } });
		wire(sheet, [4, 0], [6, 0]);
		port(sheet, "OUT", "output", 6, 0);
		port(sheet, "GND", "ground", 6, 4);
	};
	// Two low-passes in a row, a diode from their middle to the ground symbol inside, and a label there.
	const two = (type) => (sheet) => {
		port(sheet, "IN", "input", 0, 0);
		const first = add(sheet, type, 4, -1);
		const second = add(sheet, type, 24, -1, 0, { overrides: { "C1.capacitance": 2.2e-7 } });
		join(sheet, "IN_NET", [0, 0], pin(first, "IN"));
		join(sheet, "MID", pin(first, "OUT"), pin(second, "IN"), [40, 0]);
		add(sheet, "diode_1n4148", 40, 0, 1);
		for (const place of [pin(first, "GND"), pin(second, "GND"), [40, 4]]) add(sheet, "ground", ...place);
		port(sheet, "OUT", "output", 60, 0);
		join(sheet, "OUT_NET", pin(second, "OUT"), [60, 0]);
	};
	// A chain of two of those from a pulse source, the second one with a resistor two levels down of its own.
	const nested = () => {
		const project = circuit.empty();
		const inner = define(project, "B1", "Low-pass", low_pass);
		const outer = define(project, "B2", "Two low-passes", two(inner));
		add(project, "pulse_voltage", 0, 0, 1, { values: { low: 0, high: 5, delay: 0, rise: 1e-6, fall: 1e-6, width: 5e-4, period: 1e-3 } });
		add(project, "ground", 0, 4);
		const first = add(project, outer, 10, 0);
		const second = add(project, outer, 30, 0, 0, { overrides: { "X1.R1.resistance": 4700, "D1.own_temperature": 85, "D1.temperature": "own" } });
		add(project, "resistor", 50, 0, 1, { values: { resistance: 1e5 } });
		add(project, "ground", 50, 4);
		join(project, 'A', [0, 0], pin(first, "IN"));
		join(project, 'B', pin(first, "OUT"), pin(second, "IN"));
		join(project, "MID", pin(second, "OUT"), [50, 0]);
		return project;
	};
	// A CMOS inverter from a BS250 and a BS170.
	const inverter = (sheet) => {
		const upper = add(sheet, "pmos_bs250", 6, 0);
		const lower = add(sheet, "nmos_bs170", 6, 8);
		join(sheet, "GATES", pin(upper, "Gate"), pin(lower, "Gate"), [0, 4]);
		join(sheet, "DRAINS", pin(upper, "Drain"), pin(lower, "Drain"), [20, 4]);
		port(sheet, 'A', "input", 0, 4);
		port(sheet, 'Y', "output", 20, 4);
		port(sheet, "VDD", "power", ...pin(upper, "Source"));
		port(sheet, "GND", "ground", ...pin(lower, "Source"));
	};
	// Three inverters and a buffer of two, on a shared supply: the buffer's comes from a power symbol inside it.
	const gates = () => {
		const project = circuit.empty();
		const one = define(project, "B1", "Inverter", inverter);
		const buffer = define(project, "B2", "Buffer", (sheet) => {
			const first = add(sheet, one, 10, 0);
			const second = add(sheet, one, 30, 0);
			port(sheet, 'A', "input", 0, 0);
			port(sheet, 'Y', "output", 50, 0);
			join(sheet, 'A', [0, 0], pin(first, 'A'));
			join(sheet, 'N', pin(first, 'Y'), pin(second, 'A'));
			join(sheet, 'Y', pin(second, 'Y'), [50, 0]);
			for (const instance of [first, second]) {
				add(sheet, "power", ...pin(instance, "VDD"), 0, { name: "+5V" });
				add(sheet, "ground", ...pin(instance, "GND"));
			}
		});
		add(project, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
		add(project, "ground", 0, 4);
		add(project, "power", 0, 0, 0, { name: "+5V" });
		add(project, "pulse_voltage", 0, 20, 1, { values: { low: 0, high: 5, delay: 1e-7, rise: 5e-9, fall: 5e-9, width: 4e-7, period: 1e-6 } });
		add(project, "ground", 0, 24);
		let from = [0, 20];
		for (let index = 0; index < 4; index++) {
			const instance = add(project, index === 1 ? buffer : one, 10 + 20 * index, 20);
			join(project, 'N' + index, from, pin(instance, 'A'));
			from = pin(instance, 'Y');
			if (index === 1) continue;
			add(project, "power", ...pin(instance, "VDD"), 0, { name: "+5V" });
			add(project, "ground", ...pin(instance, "GND"));
		}
		add(project, "capacitor", 100, 20, 1, { values: { capacitance: 1e-10 } });
		add(project, "ground", 100, 24);
		join(project, "OUT", from, [100, 20]);
		return project;
	};
	// An LM741 follower in a block, fed by a potentiometer and a closed switch in another, whose wiper one instance has of its own.
	const chips = () => {
		const project = circuit.empty();
		const knob = define(project, "B1", "Knob", (sheet) => {
			const track = add(sheet, "potentiometer", 10, 0, 1, { values: { resistance: 10000, position: 50 } });
			const toggle = add(sheet, "toggle", 0, 0, 0, { values: { closed: true } });
			const [top, wiper, bottom] = parts.terminals(track);
			const [left, right] = parts.terminals(toggle);
			port(sheet, "TOP", "input", ...left);
			join(sheet, "TRACK", right, top);
			port(sheet, "WIPER", "output", ...wiper);
			add(sheet, "ground", ...bottom);
		});
		const follower = define(project, "B2", "Follower", (sheet) => {
			const amplifier = add(sheet, "opamp_lm741", 10, 10);
			port(sheet, "IN", "input", ...pin(amplifier, "+ input"));
			port(sheet, "OUT", "output", ...pin(amplifier, "Output"));
			join(sheet, "BACK", pin(amplifier, "Output"), pin(amplifier, "− input"));
			add(sheet, "power", ...pin(amplifier, "V+"), 0, { name: "+15V" });
			add(sheet, "power", ...pin(amplifier, "V−"), 0, { name: "-15V" });
		});
		for (const [index, [name, voltage]] of [["+15V", 15], ["-15V", -15]].entries()) {
			add(project, "dc_voltage", 10 * index, 40, 1, { values: { voltage: voltage } });
			add(project, "ground", 10 * index, 44);
			add(project, "power", 10 * index, 40, 0, { name: name });
		}
		add(project, "sine_voltage", 0, 0, 1, { values: { amplitude: 5, frequency: 1000 } });
		add(project, "ground", 0, 4);
		for (let index = 0; index < 2; index++) {
			const control = add(project, knob, 10, 20 * index, 0, index ? { overrides: { "RV1.position": 20 } } : {});
			const buffer = add(project, follower, 30, 20 * index);
			join(project, "SINE", pin(control, "TOP"));
			join(project, 'W' + index, pin(control, "WIPER"), pin(buffer, "IN"));
			add(project, "resistor", 60, 20 * index, 1, { values: { resistance: 2000 } });
			add(project, "ground", 60, 20 * index + 4);
			join(project, 'O' + index, pin(buffer, "OUT"), [60, 20 * index]);
		}
		join(project, "SINE", [0, 0]);
		return project;
	};

	// The operating point of a document: { errors, voltage(part id, terminal), engine, compiled }.
	const solve = (document) => {
		const compiled = circuit.compile(document);
		const errors = [];
		for (const error of topology.check(compiled.netlist).errors) errors.push(error.message);
		if (errors.length) return { errors: errors, compiled: compiled };
		const engine = new engine_class(compiled.netlist, document.settings.options);
		engine.operating_point();
		return { errors: errors, compiled: compiled, engine: engine, voltage: (id, terminal) => engine.voltage(compiled.whole.part_nodes.get(id)[terminal]) };
	};
	// What a probe reads at the operating point, or null when it reads nothing.
	const probed = (solved, probe) => {
		const { terms } = circuit.probe_terms(solved.compiled, probe);
		if (!terms.length) return null;
		let sum = 0;
		for (const { node, element, quantity, sign } of terms) sum += sign * (node !== undefined ? solved.engine.voltage(node) : solved.engine.measure(solved.compiled.netlist.elements[element].id)[quantity]);
		return sum;
	};

	return [
		{
			id: "blocks_flat_twin",
			group: "Blocks",
			title: "A circuit built from blocks is simulated exactly like its flat twin",
			about: "Three circuits with blocks, two of them with blocks inside blocks, against the same circuits drawn on one sheet: two chains of RC low-passes with diodes, where instances have values of their own, also two levels down; CMOS inverters and a buffer of two, whose supply comes from a power symbol inside it, switching in nanoseconds; LM741 followers behind potentiometers and closed switches. The netlists are the same, element for element and node for node, and so is every voltage at rest and at 400 instants, bit for bit.",
			run: () => [].concat(
				compared("Low-passes in low-passes", nested(), 1e-5, 2e-3),
				compared("CMOS inverters and a buffer", gates(), 1e-8, 2e-6),
				compared("Op-amps, potentiometers and switches", chips(), 1e-5, 2e-3)
			)
		},
		{
			id: "blocks_make_examples",
			group: "Blocks",
			title: "Making a block of a selection changes no connection",
			about: "Every example but the two largest, eight random boxes of parts from each, always the same ones: the parts inside a box become a block (Blocks.make), the circuit is written and read again, and solved at rest, the H-bridge with two switches closed. Each part that carries current is still there once, on the circuit or in the block, with the voltages it had, within 5 µV: a changed connection would show as volts. The simulation adds the parts in another order, so its rounding differs: a transistor's 1 Ω at a collector that only an LED's 0.6 nS hold, as in the example Transistor amplifier and switch with Q2 off, has a last digit that is worth 1 µV there. A box over most of a large circuit can ask for more pins than a block may have; that one is refused, and no other.",
			run: () => {
				let seed = 7;
				const random = () => {
					seed = (seed * 48271) % 2147483647;
					return seed / 2147483647;
				};
				let made = 0;
				let refused = 0;
				let wide = 0;
				let lost = 0;
				let repaired = 0;
				let worst = 0;
				let where = "none";
				for (const example of circuit.examples) {
					if (example.id === "rc_line" || example.id === "ring") continue;
					// Each example has its own boxes, whatever other examples there are.
					seed = 7;
					for (const letter of example.id) seed = (seed * 31 + letter.charCodeAt(0)) % 2147483647;
					for (let turn = 0; turn < 8; turn++) {
						const document = example.build();
						// A block is drawn on the schematic alone.
						for (const part of document.parts) delete part.place;
						Object.assign(document, { boards: [], jumpers: [] });
						Object.assign(document.settings, { shown: "schematic", parasitics: false });
						// With its four switches open the H-bridge's motor hangs on the leakage of parts that are off, and a solve's rounding alone moves its ends by a millivolt.
						if (example.id === "h_bridge")
							for (const part of document.parts)
								if (part.id === "S1" || part.id === "S4") part.values.closed = true;
						const before = solve(document);
						if (before.errors.length) continue;
						const box = clipboard.box({ parts: document.parts, wires: [], probes: [], notes: [] });
						const across = [box.left + random() * (box.right - box.left), box.left + random() * (box.right - box.left)].sort((a, b) => a - b);
						const down = [box.top + random() * (box.bottom - box.top), box.top + random() * (box.bottom - box.top)].sort((a, b) => a - b);
						const ids = new Set();
						let carries = false;
						for (const part of document.parts) {
							const bounds = parts.bounds(part);
							if (bounds.left < across[0] - 1 || bounds.right > across[1] + 1 || bounds.top < down[0] - 1 || bounds.bottom > down[1] + 1) continue;
							ids.add(part.id);
							if (parts.carries(part)) carries = true;
						}
						if (!carries) continue;
						const result = blocks.make(document, blocks.sheet(document, ''), '', ids);
						if (result.problem && result.problem.includes(" pins, and " + blocks.pin_limit + " is the most")) {
							wide++;
							continue;
						}
						if (result.problem) {
							refused++;
							where = example.id + ": " + result.problem;
							continue;
						}
						made++;
						const again = circuit.read(copy(document));
						repaired += again.notes.length;
						const after = solve(again.document);
						if (after.errors.length) {
							lost++;
							where = example.id + ": " + after.errors[0];
							continue;
						}
						for (const [id, nodes] of before.compiled.whole.part_nodes) {
							const now = after.compiled.whole.part_nodes.has(id) ? id : result.part.id + '.' + id;
							if (!after.compiled.whole.part_nodes.has(now)) {
								lost++;
								where = example.id + ": " + id;
								continue;
							}
							const nodes_now = after.compiled.whole.part_nodes.get(now);
							for (let terminal = 0; terminal < nodes.length; terminal++) {
								// A pin of logic on a net without a voltage has no node, before and after.
								if (nodes[terminal] >= 0 && nodes_now[terminal] >= 0) worst = Math.max(worst, Math.abs(before.voltage(id, terminal) - after.voltage(now, terminal)));
								else if (nodes[terminal] >= 0 || nodes_now[terminal] >= 0) {
									lost++;
									where = example.id + ": a pin of " + id;
								}
							}
						}
					}
				}
				return [
					check("Blocks made", made >= 50 && refused === 0 && wide < 4, made + " made, " + wide + " with too many pins, " + refused + " refused for another reason" + (refused ? ", as " + where : ''), "at least 50, at most 3, none"),
					check("Parts lost, or circuits with an error", lost === 0, lost ? lost + ", as " + where : "none", "none"),
					same("Repairs when read again", repaired, 0),
					at_most("Largest change of a voltage at rest", worst, 5e-6, "volt")
				];
			}
		},
		{
			id: "blocks_make_pins",
			group: "Blocks",
			title: "What a selection's cut nets become",
			about: "The inverter of the example CMOS inverter and NAND gate, selected with its load: the net of its gates becomes an input at the left, named by its label, the drains' an output at the right, the supply a pin at the top with the power symbol's name, and ground one at the bottom. An expression inside that reads a net outside gets a pin for it, and so does a net inside that an expression outside reads; both sources still give what they gave. Refused, with nothing changed: wires alone, a part on the breadboard, a source and the part whose current its expression reads on two sides of the cut.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				add(project, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
				add(project, "ground", 0, 4);
				add(project, "power", 0, 0, 0, { name: "+5V" });
				const upper = add(project, "pmos_bs250", 20, 10);
				const lower = add(project, "nmos_bs170", 20, 18);
				wire(project, pin(upper, "Gate"), pin(lower, "Gate"));
				wire(project, pin(upper, "Drain"), [26, 12], [26, 16], pin(lower, "Drain"));
				wire(project, [26, 14], [34, 14]);
				add(project, "net_label", 20, 14, 2, { name: "IN" });
				add(project, "net_label", 34, 14, 0, { name: "OUT" });
				add(project, "power", ...pin(upper, "Source"), 0, { name: "+5V" });
				add(project, "ground", ...pin(lower, "Source"));
				add(project, "dc_voltage", 40, 0, 1, { values: { voltage: 1 } });
				add(project, "ground", 40, 4);
				add(project, "net_label", 40, 0, 0, { name: "IN" });
				add(project, "resistor", 50, 0, 1, { values: { resistance: 1000 } });
				add(project, "net_label", 50, 0, 0, { name: "OUT" });
				add(project, "ground", 50, 4);
				const before = solve(project);
				const result = blocks.make(project, blocks.sheet(project, ''), '', new Set([upper.id, lower.id]));
				const pins = [];
				for (const one of blocks.pins(result.block)) pins.push(one.name + ' ' + one.direction + ' ' + one.side);
				checks.push(same("Pins of an inverter made from its two transistors", pins.join(", "), "+5V power top, IN input left, OUT output right, GND ground bottom"));
				const after = solve(circuit.read(copy(project)).document);
				checks.push(near("Its output, before and after", after.voltage(result.part.id + '.' + lower.id, 1), before.voltage(lower.id, 1), 1e-6, "volt"));

				const expressions = () => {
					const board = circuit.empty();
					add(board, "dc_voltage", 0, 0, 1, { values: { voltage: 3 } });
					add(board, "ground", 0, 4);
					add(board, "net_label", 0, 0, 0, { name: "IN" });
					add(board, "behavioral", 10, 0, 1, { values: { expression: "2 * V(IN)" } });
					add(board, "ground", 10, 4);
					add(board, "resistor", 10, 0, 0);
					add(board, "resistor", 14, 0, 1);
					add(board, "ground", 14, 4);
					add(board, "net_label", 14, 0, 0, { name: "MID" });
					add(board, "behavioral", 24, 0, 1, { values: { expression: "V(MID) + 1" } });
					add(board, "ground", 24, 4);
					add(board, "resistor", 30, 0, 1);
					add(board, "ground", 30, 4);
					wire(board, [24, 0], [30, 0]);
					add(board, "resistor", 0, 0, 3);
					add(board, "ground", 0, -4);
					return board;
				};
				const read = expressions();
				const taken = blocks.make(read, blocks.sheet(read, ''), '', new Set(["B1", "R1", "R2", "LBL2"]));
				const names = [];
				for (const one of taken.block ? blocks.pins(taken.block) : []) names.push(one.name + ' ' + one.direction);
				checks.push(same("Pins of a source that reads IN, and of MID, which one outside reads", names.sort().join(", "), "GND ground, IN input, MID output"));
				const solved = solve(circuit.read(copy(read)).document);
				checks.push(near("The source inside: 2 V(IN)", solved.errors.length ? NaN : solved.voltage(taken.part.id + ".B1", 0), 6, 1e-9, "volt"));
				checks.push(near("The source outside: V(MID) + 1 V", solved.errors.length ? NaN : solved.voltage("B2", 0), 4, 1e-9, "volt"));

				const refused = (label, document, ids, words) => {
					const text = JSON.stringify(document);
					const answer = blocks.make(document, blocks.sheet(document, ''), '', new Set(ids));
					checks.push(says(label, answer.problem || "made", words), same(label + ": what has changed", JSON.stringify(document) === text ? "nothing" : "something", "nothing"));
				};
				refused("Labels alone", expressions(), ["LBL1", "LBL2"], "Select the parts the block is made of");
				const reader = expressions();
				reader.parts[3].values.expression = "I(V1)";
				refused("A source without the part whose current it reads", reader, ["B1", "R1"], "Select both, or neither");
				const board = circuit.example("two_views");
				refused("A part on the breadboard", board, ["R1", "D1"], "is on the breadboard");
				return checks;
			}
		},
		{
			id: "blocks_make_probes",
			group: "Blocks",
			title: "Probes go into a block with what they are on",
			about: "The three stages of the example Blocks inside blocks become one block, X4. The probe on the current of a resistor two levels down, X3.X1.R1, is on the same resistor after it, three levels down; the two on the wires between the stages go in too, and those on the wires that reach outside stay there. Read again from its file, the circuit needs no repair.",
			run: () => {
				const project = circuit.example("blocks");
				blocks.bind(project.blocks);
				const names = () => {
					const compiled = circuit.compile(project);
					const list = [];
					for (const probe of project.probes) list.push(circuit.probe_label(compiled, project, probe) + (circuit.probe_terms(compiled, probe).terms.length ? '' : ", on nothing"));
					return list.join("; ");
				};
				const before = names();
				blocks.make(project, blocks.sheet(project, ''), '', new Set(["X1", "X2", "X3"]));
				return [
					same("Before", before, "P1; P2; P3; P4; P5 · X3.X1.R1 current"),
					same("After", names(), "P1; P2 · in X4; P3 · in X4; P4; P5 · X4.X3.X1.R1 current"),
					same("Repairs when read again", circuit.read(copy(project)).notes.join(' ') || "none", "none")
				];
			}
		},
		{
			id: "blocks_overrides",
			group: "Blocks",
			title: "An instance has values of its own",
			about: "A divider of 1 kΩ and 2 kΩ in a block, two of them in another block, and that one twice. A value set on the outermost instance wins over what the instance inside it says, which wins over the block's: each output is the closed form of its own resistors. Setting a value back to the block's removes it. An override of a part or a value that is no longer there goes when the block changes (prune), and one that a file gives wrongly is left out, and said.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const divider = define(project, "B1", "Divider", (sheet) => {
					port(sheet, "IN", "input", 0, 0);
					add(sheet, "resistor", 0, 0, 0, { values: { resistance: 1000 } });
					add(sheet, "resistor", 4, 0, 1, { values: { resistance: 2000 } });
					add(sheet, "ground", 4, 4);
					port(sheet, "OUT", "output", 4, 0);
				});
				const pair = define(project, "B2", "Pair", (sheet) => {
					const first = add(sheet, divider, 10, 0);
					const second = add(sheet, divider, 10, 10, 0, { overrides: { "R2.resistance": 3000 } });
					port(sheet, "IN", "input", 0, 0);
					port(sheet, 'A', "output", 30, 0);
					port(sheet, 'B', "output", 30, 10);
					join(sheet, "IN", [0, 0], pin(first, "IN"), pin(second, "IN"));
					join(sheet, 'A', pin(first, "OUT"), [30, 0]);
					join(sheet, 'B', pin(second, "OUT"), [30, 10]);
				});
				add(project, "dc_voltage", 0, 0, 1, { values: { voltage: 12 } });
				add(project, "ground", 0, 4);
				const plain = add(project, pair, 10, 0);
				const own = add(project, pair, 10, 10);
				join(project, "IN", [0, 0], pin(plain, "IN"), pin(own, "IN"));
				blocks.override(own, "X2.R2.resistance", 1000);
				blocks.override(own, "X1.R1.resistance", 5000);
				const read = circuit.read(copy(project));
				checks.push(same("Notes when it is read", read.notes.join(' ') || "none", "none"));
				const solved = solve(read.document);
				const expected = [["X1.X1.R2", 1000, 2000], ["X1.X2.R2", 1000, 3000], ["X2.X1.R2", 5000, 2000], ["X2.X2.R2", 1000, 1000]];
				for (const [id, upper, lower] of expected) checks.push(near(id + ", 12 V over " + upper / 1000 + " kΩ and " + lower / 1000 + " kΩ", solved.voltage(id, 0), 12 * lower / (upper + lower), 1e-9, "volt"));
				const list = [];
				for (const { key, value, own: given } of blocks.parameters(project, own))
					if (key.endsWith("resistance")) list.push(key + '=' + value + (given ? '*' : ''));
				checks.push(same("The instance's values, its own marked", list.join(' '), "X1.R1.resistance=5000* X1.R2.resistance=2000 X2.R1.resistance=1000 X2.R2.resistance=1000*"));
				blocks.override(own, "X2.R2.resistance", null);
				checks.push(near("Back to what the instance inside says", solve(circuit.read(copy(project)).document).voltage("X2.X2.R2", 0), 9, 1e-9, "volt"));
				// The divider loses R1: the values that name it go.
				const inner = blocks.find(project, "B1");
				inner.parts.splice(1, 1);
				blocks.refresh(project);
				checks.push(same("Overrides after the block lost R1", JSON.stringify(own.overrides || {}), "{}"));
				const wrong = copy(project);
				wrong.parts[3].overrides = { "X1.R2.resistance": -5, "X1.R2.color": 3, "X9.R1.resistance": 10 };
				const repaired = circuit.read(wrong);
				checks.push(same("Overrides a file gives wrongly, kept", JSON.stringify(repaired.document.parts[3].overrides || {}), "{}"));
				checks.push(says("What reading says of them", repaired.notes.join(' '), "X2"));
				return checks;
			}
		},
		{
			id: "blocks_separate",
			group: "Blocks",
			title: "One instance gets a block of its own",
			about: "In the example of three stages, each a block that holds another. X2 made separate: it is another block with the same parts, the netlist stays as it was, element for element, and an edit in X2 changes X2 alone, one in the first block the other two. X3.X1 made separate: the stage around it is one of two still, so that gets a block of its own first, and X3's own value for the capacitor stays. Where a block has one instance nothing changes, and the names count on.",
			run: () => {
				const checks = [];
				const project = circuit.read(copy(circuit.example("blocks"))).document;
				const elements = () => JSON.stringify(circuit.compile(project).netlist.elements);
				const names = () => {
					const list = [];
					for (const id of ["X1", "X1.X1", "X2", "X2.X1", "X3", "X3.X1"]) {
						const trail = blocks.trail(project, id);
						list.push(id + ' ' + trail[trail.length - 1].block.name);
					}
					return list.join(", ");
				};
				const before = elements();
				blocks.separate(project, "X2");
				checks.push(same("Its new type is there at once", Boolean(parts.types[circuit.part(project, "X2").type]), true), same("X2 separate", names(), "X1 Stage, X1.X1 Low-pass, X2 Stage 2, X2.X1 Low-pass, X3 Stage, X3.X1 Low-pass"), same("The same netlist", elements() === before, true));
				const values = (id) => {
					const compiled = circuit.compile(project);
					const list = [];
					for (const part of compiled.whole.parts)
						if (part.id.endsWith(id)) list.push(part.id + '=' + (part.values.resistance || part.values.capacitance));
					return list.join(' ');
				};
				const op_amp_of = (path) => {
					for (const part of blocks.parts_at(project, path))
						if (part.id === "U1") return part;
					return null;
				};
				checks.push(same("The op-amps of X1 and X3 are one part, X2's another", [op_amp_of("X1") === op_amp_of("X3"), op_amp_of("X1") === op_amp_of("X2")].join(), "true,false"));
				blocks.separate(project, "X3.X1");
				checks.push(same("X3.X1 separate", names(), "X1 Stage, X1.X1 Low-pass, X2 Stage 2, X2.X1 Low-pass, X3 Stage 3, X3.X1 Low-pass 2"), same("The same netlist again", elements() === before, true));
				for (const part of blocks.parts_at(project, "X3.X1"))
					if (part.id === "R1") part.values.resistance = 4700;
				checks.push(same("R1 of X3.X1 alone is another", values(".X1.R1"), "X1.X1.R1=1000 X2.X1.R1=1000 X3.X1.R1=4700"), same("C1 of X3 is still its own", values(".X1.C1"), "X1.X1.C1=1e-7 X2.X1.C1=1e-7 X3.X1.C1=2.2e-7"));
				const now = JSON.stringify(project);
				blocks.separate(project, "X3");
				blocks.separate(project, "X9");
				checks.push(same("Of a block with one instance, and of none", JSON.stringify(project) === now, true));
				const read = circuit.read(JSON.parse(now));
				const kept = [];
				for (const { name } of read.document.blocks) kept.push(name);
				checks.push(same("Notes when it is read", read.notes.join(' ') || "none", "none"), same("Its blocks", kept.join(", "), "Low-pass, Stage, Stage 2, Stage 3, Low-pass 2"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "blocks_readings",
			group: "Blocks",
			title: "Probes and readings inside an instance",
			about: "The nested low-passes at rest at 5 V. A voltage probe on a wire inside X2.X1, a current probe on X2.X1.R1 and a power probe on X1.D1 read what the same parts read in the flat twin; so do the pins of an instance: the current into its IN is that of the resistor inside, its currents add up to zero with what its grounds take, and its power is the sum of its parts'. Each probe is named by its path, V(X1.MID) reads a net inside from an expression outside, and a message about a part inside finds the instance on the sheet that is open. The panel lists a voltage and a current for each pin, or for one on a net of logic its value.",
			run: () => {
				const checks = [];
				const project = nested();
				project.parts[0].values.low = 5;
				add(project, "behavioral", 70, 0, 1, { values: { expression: "V(X1.MID)" } });
				add(project, "ground", 70, 4);
				add(project, "resistor", 80, 0, 1);
				add(project, "ground", 80, 4);
				wire(project, [70, 0], [80, 0]);
				const plain = nested();
				plain.parts[0].values.low = 5;
				const flat = solve(twin(plain));
				const solved = solve(circuit.read(copy(project)).document);
				const inside = flat.engine.measure("X2_X1_R1");
				checks.push(near("Voltage probe on the output of X2.X1", probed(solved, { id: "P1", x: 4, y: 0, path: "X2.X1" }), flat.voltage("X2_X1_R1", 1), 1e-9, "volt"));
				checks.push(near("Current probe on X2.X1.R1", probed(solved, { id: "P2", kind: "current", part: "R1", terminal: 1, path: "X2.X1" }), inside.current, 1e-12, "ampere"));
				checks.push(near("Power probe on X1.D1", probed(solved, { id: "P3", kind: "power", part: "D1", path: "X1" }), solved.engine.measure("X1.D1").power + solved.engine.measure("X1.D1.R1").power, 1e-15, "watt"));
				checks.push(near("Current into X2's first pin", probed(solved, { id: "P4", kind: "current", part: "X2", terminal: 1 }), inside.current, 1e-12, "ampere"));
				checks.push(near("The source outside that reads V(X1.MID)", solved.voltage("B1", 0), flat.voltage("X1_X1_R1", 1), 1e-9, "volt"));
				let power = 0;
				for (const [id, elements] of solved.compiled.whole.part_elements)
					if (id.startsWith("X2."))
						for (const element of elements) power += solved.engine.measure(element.id).power;
				checks.push(near("Power of X2", probed(solved, { id: "P5", kind: "power", part: "X2" }), power, 1e-15, "watt"));
				const label = (probe) => circuit.probe_label(solved.compiled, project, probe);
				checks.push(same("Name of a voltage probe inside", label({ id: "P6", x: 40, y: 0, path: "X1" }), "P6 · X1.MID"));
				checks.push(same("Name of a current probe inside", label({ id: "P7", kind: "current", part: "R1", terminal: 1, path: "X2.X1" }), "P7 · X2.X1.R1 current"));
				checks.push(same("Name of a probe on a pin", label({ id: "P8", kind: "current", part: "X2", terminal: 1 }), "P8 · X2 current, into IN"));
				checks.push(same("X2.X1.R1 on the circuit's own sheet", circuit.on_sheet(solved.compiled, "X2.X1.R1"), "X2"));
				checks.push(same("X2.X1.R1 on the sheet of X2", circuit.on_sheet(circuit.at(solved.compiled, "X2"), "X2.X1.R1"), "X1"));
				// A divider whose three pins have no other way out: its currents add up to zero.
				const three = circuit.empty();
				const type = define(three, "B1", "Low-pass", low_pass);
				add(three, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
				add(three, "ground", 0, 4);
				const instance = add(three, type, 10, 0);
				add(three, "resistor", 30, 0, 1);
				add(three, "resistor", 40, 0, 1, { values: { resistance: 100 } });
				add(three, "ground", 30, 4);
				add(three, "ground", 40, 4);
				join(three, "IN", [0, 0], pin(instance, "IN"));
				join(three, "OUT", [30, 0], pin(instance, "OUT"));
				join(three, "LOW", [40, 0], pin(instance, "GND"));
				const pins = solve(three);
				let sum = 0;
				for (let terminal = 1; terminal <= 3; terminal++) sum += probed(pins, { id: "P1", kind: "current", part: "X1", terminal: terminal });
				checks.push(near("Currents into the three pins of a block, added", sum, 0, 1e-12, "ampere"));
				// What the panel lists of an instance (Circuit.live_rows): on a net of logic a pin has a value, in place of a voltage and a current.
				const rows = (compiled, parts_there, id) => {
					const list = [];
					for (const part of parts_there)
						if (part.id === id)
							for (const row of circuit.live_rows(compiled, part)) list.push(row.label + ' ' + row.key);
					return list.join(", ");
				};
				checks.push(same("What the panel lists of X1", rows(pins.compiled, three.parts, "X1"), "IN volts, OUT volts, GND volts, Into IN terminals, Into OUT terminals, Into GND terminals, Power power"));
				let adders = null;
				for (const example of circuit.examples)
					if (example.id === "adders") adders = example.build();
				const summing = circuit.compile(adders);
				checks.push(same("What it lists of an adder, its pins on buses and nets of logic", rows(summing, adders.parts, "X1"), "A[3..0] texts, B[3..0] texts, S[3..0] texts, CIN texts, COUT texts, Power power"));
				checks.push(same("And of an adder inside that one, on its sheet", rows(circuit.at(summing, "X1"), blocks.sheet(adders, "X1").parts, "X1"), "A texts, B texts, CIN texts, S texts, COUT texts, Power power"));
				return checks;
			}
		},
		{
			id: "blocks_pins",
			group: "Blocks",
			title: "Pins keep their places, and wires follow those that move",
			about: "Inputs stand at the left, outputs at the right, supplies at the top and grounds at the bottom, or on the side the port asks for, in the order they were drawn. A pin added or removed leaves the others where they are. When a second supply pin or a longer side makes the box larger, the pins that move take the wires of every instance along, and no connection changes, on the circuit and inside other blocks; turned and mirrored instances too.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const type = define(project, "B1", "Low-pass", low_pass);
				const describe = () => {
					const list = [];
					for (const one of blocks.pins(blocks.find(project, "B1"))) list.push(one.name + ' ' + one.at.join(','));
					return list.join("  ");
				};
				const first = describe();
				checks.push(same("Pins of a low-pass", first, "IN 0,2  OUT 8,2  GND 4,5"));
				add(project, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
				add(project, "ground", 0, 4);
				const turns = [];
				for (let index = 0; index < 8; index++) {
					const instance = add(project, type, 40 + 40 * (index % 4), 40 * (index >> 2), index % 4);
					if (index > 3) instance.flip = true;
					turns.push(instance);
					// A wire of its own to each pin, with a load at its other end.
					for (const [terminal, point] of parts.terminals(instance).entries()) {
						const out = parts.outward(instance, terminal);
						const end = [point[0] + 3 * out[0], point[1] + 3 * out[1]];
						wire(project, point, end);
						if (terminal === 0) add(project, "net_label", end[0], end[1], 0, { name: "IN" });
						else if (terminal === 2) add(project, "ground", end[0], end[1]);
						else add(project, "net_label", end[0], end[1], 0, { name: "OUT" + index });
					}
				}
				add(project, "net_label", 0, 0, 0, { name: "IN" });
				const before = solve(project);
				const inner = blocks.find(project, "B1");
				// Four more inputs and three more grounds: the box grows down and to the right.
				for (let index = 0; index < 4; index++) port(inner, "IN" + index, "input", -10, 20 + 2 * index);
				for (let index = 0; index < 3; index++) port(inner, "GND" + index, "ground", 20 + 2 * index, 20);
				for (let index = 0; index < 4; index++) add(inner, "resistor", -10, 20 + 2 * index, 0);
				blocks.refresh(project);
				checks.push(says("The first three after seven more", describe(), "IN 0,2"));
				checks.push(same("The box grew, so its right and bottom pins moved", describe().includes("OUT 8,2") || describe().includes("GND 4,5"), false));
				const after = solve(project);
				let worst = 0;
				for (const instance of turns) worst = Math.max(worst, Math.abs(before.voltage(instance.id + ".R1", 1) - after.voltage(instance.id + ".R1", 1)));
				checks.push(at_most("Largest change of an output's voltage, eight ways round", worst, 1e-9, "volt"));
				let level = true;
				for (const line of project.wires)
					for (let index = 0; index < line.points.length - 1; index++)
						if (line.points[index][0] !== line.points[index + 1][0] && line.points[index][1] !== line.points[index + 1][1]) level = false;
				checks.push(same("Wires are still level and upright", level, true));
				// Removing the one in the middle leaves a gap, not a shift.
				const places = describe();
				let gone = 0;
				while (inner.parts[gone].name !== "IN1") gone++;
				inner.parts.splice(gone, 1);
				blocks.refresh(project);
				let kept = true;
				for (const one of describe().split("  "))
					if (!places.includes(one)) kept = false;
				checks.push(same("After one is removed the others are where they were", kept, true));
				// The side a port asks for.
				inner.parts[0].values.side = "top";
				blocks.refresh(project);
				checks.push(same("An input asked to the top", blocks.pins(inner)[0].side, "top"));
				// A chip's rows in its panel stand by the numbers of its package, with a pin of a person's own after them; and they come to an end where every pin is gone, or the page would stand still.
				const board = circuit.empty();
				const chip_type = blocks.import(board, blocks.library_named("74LS00"));
				blocks.bind(board.blocks);
				const chip = add(board, chip_type, 0, 0);
				chip.level = "analog";
				const rows = () => {
					const labels = [];
					for (const { label } of parts.types[chip_type].live_rows(chip, false)) labels.push(label);
					return labels.join(' ');
				};
				const sheet = blocks.find(board, blocks.id_of(chip_type));
				const usual = "1 1A 2 1B 3 1Y 4 2A 5 2B 6 2Y 7 GND 8 3Y 9 3A 10 3B 11 4Y 12 4A 13 4B 14 VCC";
				const into = "Into " + usual.replace(/ (?=\d+ )/g, " Into ");
				checks.push(same("A 74LS00's pins and currents", rows(), usual + ' ' + into + " Power"));
				port(sheet, "OWN", "input", 200, 200);
				blocks.refresh(board);
				checks.push(same("With a pin of its own", rows(), usual + " OWN " + into + " Into OWN Power"));
				const others = [];
				for (const part of sheet.parts)
					if (part.type !== "port") others.push(part);
				sheet.parts = others;
				blocks.refresh(board);
				checks.push(same("Without any", rows(), "Power"));
				return checks;
			}
		},
		{
			id: "blocks_pins_go",
			group: "Blocks",
			title: "Pins that go",
			about: "Each port of six blocks of the library is taken away in turn, while every pin of an instance has a wire with a net label at its end, four ways round, or the label itself. The pins that stay may move, as the box gets smaller: each is on its own net then, and on no other's.",
			run: () => {
				const checks = [];
				for (const name of ["CMOS NAND gate", "RTL NOR gate", "74LS00", "74LS138", "74LS161A", "74LS245"]) {
					const library = blocks.library_named(name);
					const wrong = [];
					let tried = 0;
					for (let gone = 0; ; gone++) {
						let more = true;
						for (const length of [6, 0]) {
							const project = circuit.empty();
							blocks.bind([]);
							const type = blocks.import(project, library);
							blocks.bind(project.blocks);
							const instance = add(project, type, 40, 40, length ? gone % 4 : 0);
							const pins = parts.types[type].pin_list;
							more = gone < pins.length;
							if (!more) break;
							const named = new Map();
							for (const [index, [x, y]] of parts.terminals(instance).entries()) {
								const [dx, dy] = parts.outward(instance, index);
								const end = [x + length * dx, y + length * dy];
								if (length) wire(project, [x, y], end);
								named.set(pins[index].port, 'N' + index);
								join(project, 'N' + index, end);
							}
							const sheet = blocks.find(project, blocks.id_of(type));
							const kept = [];
							for (const part of sheet.parts)
								if (part.id !== pins[gone].port) kept.push(part);
							sheet.parts = kept;
							blocks.refresh(project);
							tried++;
							const connections = circuit.connections(project);
							const net = ([x, y]) => connections.find(circuit.key(x, y));
							for (const [index, place] of parts.terminals(instance).entries()) {
								const labels = [];
								for (const part of project.parts)
									if (part.type === "net_label" && net(parts.terminals(part)[0]) === net(place)) labels.push(part.name);
								if (labels.join('+') !== named.get(parts.types[type].pin_list[index].port)) wrong.push(pins[gone].name + " gone: " + parts.types[type].pin_list[index].name + " on " + (labels.join('+') || "nothing"));
							}
						}
						if (!more) break;
					}
					checks.push(same(name + ": pins on another net, of " + tried + " times", wrong.join(", ") || "none", "none"));
				}
				return checks;
			}
		},
		{
			id: "blocks_files",
			group: "Blocks",
			title: "Files with blocks",
			about: "A circuit with blocks inside blocks comes back from its file as it was written. What a file gives wrongly is repaired and said: a block that holds itself, by way of another too, loses the instance; an instance of a block that is not there is left out; two blocks with one id are told apart; a port on the circuit itself and a part on a breadboard inside a block are put right. A file from before version 7 opens with no blocks.",
			run: () => {
				const checks = [];
				for (const [label, project] of [["Nested low-passes", nested()], ["CMOS inverters", gates()], ["Op-amps and potentiometers", chips()]]) {
					const text = JSON.stringify(project);
					const again = circuit.read(JSON.parse(text));
					checks.push(same(label + ": repairs", again.notes.join(' ') || "none", "none"));
					checks.push(same(label + ": the same file", JSON.stringify(again.document) === text, true));
				}
				const loop = nested();
				blocks.find(loop, "B1").parts.push(Object.assign(parts.create("resistor", 100, 100, []), { id: "X1", type: "block:B2", values: {} }));
				const open = circuit.read(copy(loop));
				let holds = false;
				for (const block of open.document.blocks)
					for (const part of block.parts)
						if (blocks.is(part) && blocks.holds(open.document, blocks.id_of(part.type), block.id)) holds = true;
				checks.push(same("A block inside itself, after reading", holds, false));
				checks.push(same("It is said", open.notes.length > 0, true));
				checks.push(same("It compiles", topology.check(circuit.compile(open.document).netlist).errors.length, 0));
				const missing = nested();
				missing.blocks.splice(0, 1);
				const without = circuit.read(copy(missing));
				checks.push(says("An instance of a block that is not there", without.notes.join(' '), "B1"));
				const twice = nested();
				const second = copy(twice.blocks[0]);
				second.name = "Another";
				twice.blocks.push(second);
				const told = circuit.read(copy(twice));
				const ids = [];
				for (const block of told.document.blocks) ids.push(block.id);
				checks.push(same("Blocks with one id", new Set(ids).size, 3));
				// A chip has its times by its pins, which are known once its own block is read, so the block that holds it may stand first in the file.
				const chip = circuit.empty();
				const gate = blocks.import(chip, "library:74ls00");
				blocks.bind(chip.blocks);
				define(chip, "B1", "Holder", (sheet) => {
					add(sheet, gate, 0, 0, 0, { values: { timing: "maximum" } });
				});
				for (const order of [chip.blocks.slice(), chip.blocks.slice().reverse()]) {
					const { document: held, notes: said } = circuit.read(copy(Object.assign({}, chip, { blocks: order })));
					const [inside] = blocks.find(held, "B1").parts;
					checks.push(same("A chip's times in a block, " + order[0].name + " first", inside.values.timing + ", " + (said.join(' ') || "no notes"), "maximum, no notes"));
				}
				const outside = nested();
				port(outside, "LOST", "input", 90, 0);
				checks.push(same("A port on the circuit itself is kept, and joins nothing", topology.check(circuit.compile(circuit.read(copy(outside)).document).netlist).errors.length, 0));
				const old = JSON.parse(JSON.stringify(circuit.examples[0].build()));
				old.version = 6;
				delete old.blocks;
				const opened = circuit.read(old);
				checks.push(same("A version 6 file: repairs", opened.notes.join(' ') || "none", "none"));
				checks.push(same("A version 6 file: blocks", JSON.stringify(opened.document.blocks), "[]"));
				return checks;
			}
		},
		{
			id: "blocks_copy",
			group: "Blocks",
			title: "A copied block carries its definition along",
			about: "X1 of the nested low-passes, copied as text and pasted into an empty project: both definitions come along, and it is simulated as in the first. Pasted again, it uses the definitions that are there. Into a project where another block has the id B1, that one stays and the new one gets an id of its own, in the blocks that hold it too. Into the sheet of its own block it is refused. A block of the tool's library becomes a definition of the project once, however often it is placed.",
			run: () => {
				const checks = [];
				const source = nested();
				const taken = clipboard.text(clipboard.take(source, new Set(["X1"])), "A circuit");
				const into = (project) => {
					const fragment = clipboard.read(taken).fragment;
					const adopted = clipboard.adopt(project, fragment);
					if (adopted.problem) return adopted;
					project.blocks = adopted.blocks;
					clipboard.place(project, adopted.fragment, [0, 40 * project.parts.length]);
					blocks.bind(project.blocks);
					return adopted;
				};
				const names = (project) => {
					const list = [];
					for (const block of project.blocks) list.push(block.id + ' ' + block.name);
					return list.join(", ");
				};
				const empty = circuit.empty();
				into(empty);
				checks.push(same("Definitions in an empty project", names(empty), "B1 Low-pass, B2 Two low-passes"));
				into(empty);
				checks.push(same("After a second paste", names(empty) + "; " + empty.parts.length + " instances", "B1 Low-pass, B2 Two low-passes; 2 instances"));
				const other = circuit.empty();
				define(other, "B1", "Divider", (sheet) => {
					port(sheet, "IN", "input", 0, 0);
					add(sheet, "resistor", 0, 0, 0, { values: { resistance: 47 } });
					port(sheet, "OUT", "output", 4, 0);
				});
				into(other);
				checks.push(same("Where another block has the id B1", names(other), "B1 Divider, B1_2 Low-pass, B2 Two low-passes"));
				const compiled = circuit.compile(circuit.read(copy(other)).document);
				const values = [];
				for (const part of compiled.whole.parts)
					if (part.type === "resistor") values.push(part.id + '=' + part.values.resistance);
				checks.push(same("Its resistors", values.join(' '), "X1.X1.R1=1000 X1.X2.R1=1000"));
				checks.push(same("The project it came from", names(source), "B1 Low-pass, B2 Two low-passes"));
				blocks.bind(source.blocks);
				const inside = clipboard.adopt(blocks.sheet(source, "X1"), clipboard.read(taken).fragment);
				checks.push(says("Into its own block", inside.problem || "taken", "cannot contain itself"));
				return checks;
			}
		},
		{
			id: "blocks_names",
			group: "Blocks",
			title: "Names inside blocks",
			about: "A net label inside a block names a net of that block alone, one for each instance: MID in two instances of a divider are two nets, and MID outside a third. A power symbol's name and ground are one net everywhere. An expression inside a block reads the block's own nets first. A power net that no source drives is said once, not for every instance.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const type = define(project, "B1", "Divider", (sheet) => {
					add(sheet, "power", 0, 0, 0, { name: "+5V" });
					add(sheet, "resistor", 0, 0, 1, { values: { resistance: 1000 } });
					add(sheet, "net_label", 0, 4, 0, { name: "MID" });
					add(sheet, "resistor", 0, 4, 1, { values: { resistance: 1000 } });
					add(sheet, "ground", 0, 8);
					add(sheet, "behavioral", 10, 0, 1, { values: { expression: "V(MID) * 2 + V(+5V)" } });
					add(sheet, "ground", 10, 4);
					port(sheet, "OUT", "output", 10, 0);
				});
				add(project, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
				add(project, "ground", 0, 4);
				add(project, "power", 0, 0, 0, { name: "+5V" });
				add(project, "dc_voltage", 10, 0, 1, { values: { voltage: 1 } });
				add(project, "ground", 10, 4);
				add(project, "net_label", 10, 0, 0, { name: "MID" });
				add(project, "resistor", 10, 0, 0);
				add(project, "ground", 14, 0);
				const first = add(project, type, 30, 0);
				const second = add(project, type, 50, 0, 0, { overrides: { "R2.resistance": 4000 } });
				for (const [index, instance] of [first, second].entries()) {
					const point = pin(instance, "OUT");
					add(project, "resistor", point[0], point[1], 0);
					add(project, "ground", point[0] + 4, point[1]);
					checks.push(same("Pins of X" + (index + 1), parts.pin_names(instance).join(' '), "OUT"));
				}
				const solved = solve(circuit.read(copy(project)).document);
				checks.push(same("Errors", solved.errors.join(' ') || "none", "none"));
				checks.push(near("MID in X1", solved.voltage("X1.R2", 0), 2.5, 1e-9, "volt"));
				checks.push(near("MID in X2, with 4 kΩ of its own", solved.voltage("X2.R2", 0), 4, 1e-9, "volt"));
				checks.push(near("MID outside", solved.voltage("R1", 0), 1, 1e-9, "volt"));
				checks.push(near("X2's expression, 2 V(MID) + V(+5V)", solved.voltage("X2.B1", 0), 13, 1e-9, "volt"));
				const undriven = copy(project);
				undriven.parts.splice(0, 1);
				const messages = [];
				for (const warning of circuit.compile(circuit.read(undriven).document).name_warnings)
					if (warning.message.startsWith("No source drives +5V")) messages.push(warning.message);
				checks.push(same("Times it is said that no source drives +5V", messages.length, 1));

				// On one sheet equal names are one net, whatever marks them, inside a block as on the top sheet.
				const beside = circuit.empty();
				add(beside, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
				add(beside, "ground", 0, 4);
				add(beside, "power", 0, 0, 0, { name: "+5V" });
				const mixed = define(beside, "B1", "Label and symbol", (sheet) => {
					add(sheet, "power", 0, 0, 0, { name: "+5V" });
					add(sheet, "resistor", 0, 0, 1, { values: { resistance: 1000 } });
					add(sheet, "ground", 0, 4);
					add(sheet, "net_label", 10, 0, 0, { name: "+5V" });
					add(sheet, "resistor", 10, 0, 1, { values: { resistance: 1000 } });
					add(sheet, "ground", 10, 4);
				});
				const alone = define(beside, "B2", "Label of its own", (sheet) => {
					port(sheet, "IN", "input", 0, 0);
					add(sheet, "resistor", 0, 0, 0, { values: { resistance: 1000 } });
					add(sheet, "net_label", 4, 0, 0, { name: "+5V" });
					add(sheet, "resistor", 4, 0, 1, { values: { resistance: 1000 } });
					add(sheet, "ground", 4, 4);
					add(sheet, "behavioral", 20, 0, 1, { values: { expression: "V(+5V)" } });
					add(sheet, "ground", 20, 4);
					add(sheet, "resistor", 20, 0, 0);
					add(sheet, "ground", 24, 0);
				});
				add(beside, mixed, 30, 0);
				add(beside, "power", ...pin(add(beside, alone, 50, 0), "IN"), 0, { name: "+5V" });
				const both = solve(circuit.read(copy(beside)).document);
				checks.push(near("A label beside a power symbol of its name, in a block", both.voltage("X1.R2", 0), 5, 1e-9, "volt"));
				checks.push(near("A label whose name only another sheet's symbol has", both.voltage("X2.R2", 0), 2.5, 1e-9, "volt"));
				checks.push(near("An expression there reads the block's own", both.voltage("X2.B1", 0), 2.5, 1e-9, "volt"));

				// A block made of what a label joins to a power symbol outside, or of both.
				for (const [label, taken, names] of [["the label", ["R1", "GND2", "LBL1"], "+5V power"], ["the label and a symbol", ["R1", "GND2", "LBL1", "R2", "GND3", "PWR2"], "none"]]) {
					const sheet = circuit.empty();
					add(sheet, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
					add(sheet, "ground", 0, 4);
					add(sheet, "power", 0, 0, 0, { name: "+5V" });
					add(sheet, "resistor", 20, 0, 1, { values: { resistance: 1000 } });
					add(sheet, "ground", 20, 4);
					add(sheet, "net_label", 20, 0, 0, { name: "+5V" });
					add(sheet, "resistor", 30, 0, 1, { values: { resistance: 1000 } });
					add(sheet, "ground", 30, 4);
					add(sheet, "power", 30, 0, 0, { name: "+5V" });
					const { block, problem } = blocks.make(sheet, sheet, '', new Set(taken));
					const pins = [];
					for (const one of block ? blocks.pins(block) : []) pins.push(one.name + ' ' + one.direction);
					checks.push(same("Pins of a block made with " + label + " in it", problem || pins.join() || "none", names));
					if (block) checks.push(near("Its resistor's voltage", solve(circuit.read(copy(sheet)).document).voltage("X1.R1", 0), 5, 1e-9, "volt"));
				}
				return checks;
			}
		},
		{
			id: "blocks_open",
			group: "Blocks",
			title: "An open input of a block is said of the block's own pin",
			about: "An input that nothing drives reads X, and the page says which one. For an input inside a block it names the pin where the wire comes out, of the outermost block that has one, in every instance, since that is where it can be connected. What stays inside a block is its definition's own and is said once. So for a block in a block, for a bus with some of its bits driven, for a pin that is an output, and for a block that runs as switches.",
			run: () => {
				const checks = [];
				const told = (project) => {
					const { document } = circuit.read(copy(project));
					const warning = circuit.undriven_warning(circuit.compile(document));
					if (!warning) return "nothing";
					const [, named] = /^Nothing drives (.*), so (?:it reads|they read) X, never 0/.exec(warning.message) || ['', warning.message];
					return named + ", shows " + warning.elements.join(' ');
				};
				const drive = (sheet, instance, name) => {
					const [x, y] = pin(instance, name);
					add(sheet, "logic_input", x - 4, y);
				};

				const project = circuit.empty();
				const pair = define(project, "B1", "Pair", (sheet) => {
					const [a, b, y] = parts.terminals(add(sheet, "logic_and", 10, 0));
					port(sheet, 'A', "input", ...a);
					port(sheet, 'B', "input", ...b);
					port(sheet, 'Y', "output", ...y);
				});
				const first = add(project, pair, 20, 0);
				checks.push(same("One instance", told(project), "X1's inputs A and B, shows X1"));
				drive(project, first, 'A');
				drive(project, first, 'B');
				checks.push(same("With both driven", told(project), "nothing"));
				add(project, pair, 40, 0);
				checks.push(same("And a second instance, open", told(project), "X2's inputs A and B, shows X2"));

				// In a block around it, A comes out as P and B does not; an OR there has one input on B's wire and one on nothing.
				const nest = define(project, "B2", "Nest", (sheet) => {
					const inner = add(sheet, pair, 20, 0);
					port(sheet, 'P', "input", ...pin(inner, 'A'));
					join(sheet, "INSIDE", pin(inner, 'B'), parts.terminals(add(sheet, "logic_or", 20, 20))[0]);
				});
				project.parts.splice(0, project.parts.length);
				add(project, nest, 0, 0);
				add(project, nest, 20, 0);
				checks.push(same("Two instances of a block with a block in it", told(project), "X1's input P, X1.X1's input B, X1.U1's inputs A and B and X2's input P, shows X1 X1.X1 X1.U1 X2"));

				// A memory that runs as its behavior is one part: of the two bits of its address, A0 is driven outside.
				const some = circuit.empty();
				const split = define(some, "B1", "Split", (sheet) => {
					const memory = add(sheet, "library:ram", 40, 0);
					memory.level = "behavior";
					const [bus, low, high] = parts.terminals(add(sheet, "bus_splitter", 0, 0, 0, { values: { width: 2 } }));
					join(sheet, "ADDRESS[1..0]", bus, pin(memory, "A[1..0]"));
					port(sheet, "A0", "input", ...low);
					port(sheet, "A1", "input", ...high);
				});
				drive(some, add(some, split, 0, 0), "A0");
				checks.push(same("One bit of two driven", told(some), "X1's input A1 and X1.X1's inputs WE and D[3..0], shows X1 X1.X1"));

				// Y only shows what is on that wire, so nothing outside is told to drive it.
				const other = circuit.empty();
				const blind = define(other, "B1", "Blind", (sheet) => {
					const [a, , y] = parts.terminals(add(sheet, "logic_and", 10, 0));
					port(sheet, 'Y', "output", ...a);
					port(sheet, 'Q', "output", ...y);
				});
				add(other, blind, 0, 0);
				checks.push(same("A wire that comes out at an output", told(other), "X1.U1's inputs A and B, shows X1.U1"));

				const switched = circuit.empty();
				add(switched, "dc_voltage", 0, 0, 1, { values: { voltage: 5 } });
				add(switched, "ground", 0, 4);
				add(switched, "power", 0, 0, 0, { name: "VCC" });
				const shell = define(switched, "B1", "Shell", (sheet) => {
					const gate = add(sheet, "library:cmos_nand", 20, 0);
					gate.level = "switch";
					port(sheet, 'P', "input", ...pin(gate, 'A'));
					add(sheet, "power", ...pin(gate, "VDD"), 0, { name: "VCC" });
					add(sheet, "ground", ...pin(gate, "GND"));
				});
				add(switched, shell, 20, 0);
				checks.push(same("Transistors that run as switches", told(switched), "X1's input P and X1.X1's input B, shows X1 X1.X1"));
				return checks;
			}
		},
		{
			id: "blocks_breadboard",
			group: "Blocks",
			title: "An instance beside the breadboard",
			about: "An instance is no real part: it stands beside the breadboard as a box with a lead for each pin, which goes in a hole. A divider of 1 Ω and 1 Ω in a block, fed 1 V through the strips of a BB830: on the board alone, with no wire on the schematic, it gives 0.5 V. With the board's parasitics on, the current goes through four contacts of 10 mΩ, two of the source's leads and two of the instance's, so the lower resistor has 1 V / 2.04.",
			run: () => {
				const checks = [];
				const build = (parasitics) => {
					const project = circuit.empty();
					const type = define(project, "B1", "Divider", (sheet) => {
						port(sheet, "IN", "input", 0, 0);
						add(sheet, "resistor", 0, 0, 0, { values: { resistance: 1 } });
						port(sheet, "OUT", "output", 4, 0);
						add(sheet, "resistor", 4, 0, 1, { values: { resistance: 1 } });
						port(sheet, "GND", "ground", 4, 4);
					});
					add(project, "dc_voltage", 0, 0, 1, { values: { voltage: 1 } }).place = { x: 0, y: 24, leads: ["b5", "b15"] };
					add(project, "ground", 0, 4);
					add(project, type, 10, 0).place = { x: 20, y: 24, leads: ["a5", "a10", "a15"] };
					add(project, "resistor", 30, 0, 1, { values: { resistance: 1e6 } }).place = { leads: ["c10", "c15"] };
					project.boards.push({ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 });
					Object.assign(project.settings, { shown: "breadboard", parasitics: parasitics });
					const read = circuit.read(copy(project));
					checks.push(same("Repairs" + (parasitics ? ", with parasitics" : ''), read.notes.join(' ') || "none", "none"));
					return read.document;
				};
				for (const [label, parasitics, target] of [["Lower resistor, ideal contacts", false, 0.5], ["Lower resistor, through four contacts of 10 mΩ", true, 1 / 2.04]]) {
					const solved = solve(build(parasitics));
					checks.push(near(label, solved.errors.length ? NaN : solved.voltage("X1.R2", 0) - solved.voltage("X1.R2", 1), target, 1e-6, "volt"));
				}
				return checks;
			}
		},
	];
}

module.exports = { tests: tests };
