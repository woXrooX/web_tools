/*
	circuit_simulator: tests of blocks, circuits inside a circuit (roadmap step 6.1), run by run.js in Node.

	A circuit built from blocks must be simulated exactly like the same circuit drawn flat. The flat twin is made here,
	without Blocks.flatten: every part of every instance on one sheet, X1.R2 as X1_R2, and each pin joined to its port by
	two net labels of one name. The two netlists must be the same, element for element and node for node, and so every
	voltage at every instant, bit for bit.
	- Making a block from a selection keeps every connection: random selections of every example, before and after.
	- What a selection's cut nets become: names, directions, sides, and what is refused; which way each kind of pin makes them go, wherever it is drawn.
	- Overrides, the names of nets, probes and readings inside an instance, and the currents into its pins.
	- Each instance's own: an edit in one changes no other, which definitions are the same, what goes with a part that is deleted, and where the values go that a file has an instance give.
	- The color of a block's border: how it is written, whose it is, what goes along with it, and that nothing in the circuit goes by it.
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
			about: "Every example but the two largest, eight random boxes of parts from each, always the same ones: the parts inside a box become a block (Blocks.make), the circuit is written and read again, and solved at rest, the H-bridge with two switches closed. Each part that carries current is still there once, on the circuit or in the block, with the voltages it had, within 5 µV: a changed connection would show as volts. The simulation adds the parts in another order, so its rounding differs: a transistor's 1 Ω at a collector that only an LED's 0.6 nS hold, as in the example Transistor amplifier and switch with Q2 off, has a last digit that is worth 1 µV there. A box over most of a large circuit can ask for more pins than a block may have; that one is refused, and no other. And the pins: none that a gate or a block inside drives is an input, a supply or a ground, and none that they only read is an output.",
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
				let pins = 0;
				let turned = 0;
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
						const inner = circuit.connections(result.block);
						for (const { part, key } of inner.terminals) {
							if (part.type !== "port") continue;
							const ways = new Set();
							for (const other of inner.terminals) {
								if (inner.find(other.key) !== inner.find(key)) continue;
								const { block, pin_list, logic } = parts.types[other.part.type];
								if (block || logic) ways.add(block ? pin_list[other.index].direction : { in: "input", out: "output" }[logic.roles(other.part)[other.index]]);
							}
							if (ways.has("output") || (ways.has("input") && ways.size === 1)) pins++;
							if (ways.has("output") ? !["output", "both"].includes(part.values.direction) : ways.has("input") && ways.size === 1 && part.values.direction === "output") turned++;
						}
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
					at_most("Largest change of a voltage at rest", worst, 5e-6, "volt"),
					check("Pins on gates and blocks that go the other way", pins > 100 && turned === 0, turned + " of " + pins, "0 of more than 100")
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
			id: "blocks_make_directions",
			group: "Blocks",
			title: "The pins of a new block go the way that the pins inside it do",
			about: "Small boards, a part or two of each made into a block, most of them drawn so that the side at which a net leaves would say the contrary. A gate's pins, those of a block, of all five directions, and those of the op-amps, the regulator, the timer, the motor drivers, a transistor and a controlled source keep theirs. A supply: what a power symbol names or a source outside feeds, but not a gate alone that is tied to it, nor what the block itself gives. Two-way: a net that is driven and read inside, and driven outside too. A bus: by what is on its bits. Where a resistor's ends say nothing, the pins outside do, and only then the side. In a block inside another the supply and the ground come from ports. A pin gets no name that another net inside has.",
			run: () => {
				const checks = [];
				const said = (label, result, limit) => {
					const list = [];
					for (const { name, direction } of result.block ? blocks.pins(result.block) : []) list.push(name + ' ' + direction);
					checks.push(same(label, result.problem || list.sort().join(", "), limit));
				};
				// A block of the parts that draw(board) returns, and the pins it gets.
				const made = (label, draw, limit) => {
					const board = circuit.empty();
					const ids = new Set();
					for (const part of draw(board)) ids.add(part.id);
					said(label, blocks.make(board, blocks.sheet(board, ''), '', ids), limit);
				};
				// A part with a net label on each of its pins, by the pin's name; nets: other names for some, or null for none; rails: power symbols for some.
				const named = (board, type, x, y, { turns = 0, nets = {}, rails = {} } = {}) => {
					const part = add(board, type, x, y, turns);
					for (const name of parts.pin_names(part)) {
						if (rails[name]) add(board, "power", ...pin(part, name), 0, { name: rails[name] });
						else if (nets[name] !== null) join(board, nets[name] || name, pin(part, name));
					}
					return part;
				};
				const five = (board) => define(board, "B1", "All five", (sheet) => {
					for (const [index, direction] of ["input", "output", "both", "power", "ground"].entries()) {
						port(sheet, direction, direction, 0, 4 * index);
						add(sheet, "resistor", 0, 4 * index);
					}
				});

				// Turned by half a turn: what reads is at the right.
				for (const [type, limit] of [
					["logic_nand", "A input, B input, Y output"],
					["logic_d_flipflop", "Clock input, D input, Q output, Q̅ output"],
					["npn_2n3904", "Base input, Collector output, Emitter input"],
					["vcvs", "Control + input, Control − input, Output + output, Output − output"],
					["opamp_ideal", "+ input input, Output output, − input input"],
					["opamp_lm741", "+ input input, Output output, V+ power, V− power, − input input"],
					["regulator_7805", "Ground ground, Input power, Output output"],
					["timer_tlc555", "Control input, Discharge output, Ground ground, Output output, Reset input, Supply power, Threshold input, Trigger input"],
					["driver_l293d", "1,2EN input, 1A input, 1Y output, 2A input, 2Y output, 3,4EN input, 3A input, 3Y output, 4A input, 4Y output, Ground ground, VCC1 power, VCC2 power"],
					["driver_uln2003a", "1B input, 1C output, 2B input, 2C output, 3B input, 3C output, 4B input, 4C output, 5B input, 5C output, 6B input, 6C output, 7B input, 7C output, COM input, E ground"]
				])
					made(parts.types[type].label + ", turned", (board) => [named(board, type, 0, 0, { turns: 2 })], limit);
				made("A block's pins, turned", (board) => [named(board, five(board), 0, 0, { turns: 2 })], "both both, ground ground, input input, output output, power power");
				made("A two-way pin on the supply", (board) => [named(board, five(board), 0, 0, { nets: { both: "power" } })], "ground ground, input input, output output, power power");

				for (const [label, type, rails, limit] of [
					["A timer's supply and reset on +5V", "timer_tlc555", { Reset: "+5V", Supply: "+5V" }, "+5V power, Control output, Discharge output, Ground ground, Output output, Threshold input, Trigger input"],
					["A timer from -5V to +5V", "timer_tlc555", { Ground: "-5V", Supply: "+5V" }, "+5V power, -5V ground, Control output, Discharge output, Output output, Reset input, Threshold input, Trigger input"],
					["A regulator that gives +5V", "regulator_7805", { Output: "+5V" }, "+5V output, Ground ground, Input power"],
					["A gate tied to +5V", "pmos_bs250", { Gate: "+5V" }, "Drain output, PIN1 input, Source output"],
					["A gate and a source on +5V", "pmos_bs250", { Gate: "+5V", Source: "+5V" }, "+5V power, Drain output"],
					["A gate and a drain on +5V", "nmos_2n7000", { Gate: "+5V", Drain: "+5V" }, "+5V power, Source output"],
					["A collector on +5V", "npn_2n3904", { Collector: "+5V" }, "+5V power, Base input, Emitter output"]
				])
					made(label, (board) => [named(board, type, 0, 0, { rails: rails })], limit);
				made("A gate on +5V, with the symbol", (board) => {
					const transistor = named(board, "pmos_bs250", 0, 0, { rails: { Gate: "+5V" } });
					const [, symbol] = board.parts;
					const [x, y] = pin(transistor, "Gate");
					wire(board, [x, y], [x, y + 10]);
					add(board, "resistor", x, y + 10);
					return [transistor, symbol];
				}, "+5V power, Drain output, Source output");
				made("A regulator that feeds a timer inside, and others", (board) => [named(board, "regulator_7805", 0, 0, { nets: { Output: "RAIL" } }), named(board, "timer_tlc555", 20, 0, { nets: { Supply: "RAIL", Reset: "RAIL" } })], "Control output, Discharge output, Ground ground, Input power, Output output, RAIL output, Threshold input, Trigger input");
				made("A source of +5V, and a resistor on +5V", (board) => {
					const source = add(board, "dc_voltage", 0, 0, 1);
					add(board, "ground", 0, 4);
					const load = add(board, "resistor", 20, 0);
					add(board, "power", 20, 0, 0, { name: "+5V" });
					join(board, "OUT", [24, 0]);
					return [source, load, add(board, "power", 0, 0, 0, { name: "+5V" })];
				}, "+5V output, GND ground, OUT output");

				// A resistor from the net OUT to an end of a source, whose other end is on ground, and the source itself.
				const supplied = (type, end, values = {}) => (board) => {
					const source = add(board, type, 20, 0, 1, { values: values });
					const load = add(board, "resistor", 0, 0);
					const ends = parts.terminals(source);
					wire(board, [4, 0], [16, 0], [16, ends[end][1]], ends[end]);
					add(board, "ground", ...ends[1 - end]);
					join(board, "OUT", [0, 0]);
					return [load, source];
				};
				for (const type of ["dc_voltage", "battery_9v", "bench_supply"]) {
					made(parts.types[type].label + " outside", (board) => supplied(type, 0)(board).slice(0, 1), "OUT input, VCC power");
					made(parts.types[type].label + " inside", (board) => supplied(type, 0)(board).slice(1), "GND ground, PIN1 output");
				}
				for (const [label, type, end, values, limit] of [
					["The − of a battery outside", "battery_9v", 1, {}, "OUT input, PIN1 output"],
					["A pulse source outside", "pulse_voltage", 0, {}, "OUT input, PIN1 input"],
					["A behavioral source outside", "behavioral", 0, {}, "OUT input, PIN1 input"],
					["A current source outside", "dc_current", 0, {}, "OUT input, PIN1 output"],
					["An ohmmeter outside", "multimeter", 0, { function: "resistance" }, "OUT input, PIN1 output"]
				])
					made(label, (board) => supplied(type, end, values)(board).slice(0, 1), limit);

				// A net of two gates inside, and one of a gate outside.
				for (const [label, inside, outside, limit] of [
					["A net driven and read inside", ["logic_tristate", "logic_not"], null, "A input, EN input, NET output, Y output"],
					["The same, driven outside as well", ["logic_tristate", "logic_not"], "logic_tristate", "A input, EN input, NET both, Y output"],
					["A net driven inside and outside, and read by neither", ["logic_tristate"], "logic_tristate", "A input, EN input, NET output"]
				])
					made(label, (board) => {
						const taken = [];
						for (const type of inside) taken.push(named(board, type, 0, 10 * taken.length, { nets: type === "logic_not" ? { A: "NET" } : { Y: "NET" } }));
						if (outside) named(board, outside, 0, 20, { nets: { A: "OTHER", Y: "NET", EN: "OTHER_EN" } });
						return taken;
					}, limit);

				/*
					A bus of four bits to the right of its splitter, which leads to four gates' inputs or outputs, or to four two-way pins. ground: whether another splitter outside has the bus's last bit on ground.
				*/
				const bus = (board, reads, ground) => {
					const splitter = add(board, "bus_splitter", 30, 0, 0, { values: { width: 4, each: 1 } });
					splitter.flip = true;
					const [end, ...branches] = parts.terminals(splitter);
					const taken = [splitter];
					for (const [bit, branch] of branches.entries()) {
						const gate = add(board, "logic_not", 10, 10 * bit, reads ? 2 : 0);
						taken.push(gate);
						wire(board, branch, pin(gate, reads ? 'A' : 'Y'));
						join(board, "BIT" + bit, pin(gate, reads ? 'Y' : 'A'));
					}
					join(board, "BUS[3..0]", end);
					if (!ground) return taken;
					const other = add(board, "bus_splitter", 40, 0, 0, { values: { width: 4, each: 1 } });
					join(board, "BUS[3..0]", parts.terminals(other)[0]);
					add(board, "ground", ...parts.terminals(other)[4]);
					return taken;
				};
				made("A bus that four gates read", (board) => bus(board, true, false), "BIT0 output, BIT1 output, BIT2 output, BIT3 output, BUS[3..0] input");
				made("The same, a bit of it on ground outside", (board) => bus(board, true, true), "BIT0 output, BIT1 output, BIT2 output, BIT3 output, BUS[3..0] input");
				made("A bus that four gates drive", (board) => bus(board, false, false), "BIT0 input, BIT1 input, BIT2 input, BIT3 input, BUS[3..0] output");
				made("A bus with a two-way pin on a bit", (board) => {
					const splitter = add(board, "bus_splitter", 0, 0, 0, { values: { width: 4, each: 1 } });
					const block = named(board, five(board), 20, 0, { nets: { both: null } });
					wire(board, parts.terminals(splitter)[1], pin(block, "both"));
					join(board, "BUS[3..0]", parts.terminals(splitter)[0]);
					return [splitter, block];
				}, "BUS[3..0] both, ground ground, input input, output output, power power");
				made("A display's bus, its last bit on +5V", (board) => {
					const splitter = add(board, "bus_splitter", 0, 0, 0, { values: { width: 4, each: 1 } });
					const display = add(board, "logic_hex_display", -20, 0);
					const [end, ...branches] = parts.terminals(splitter);
					wire(board, end, [-2, 0], [-2, -10], [-24, -10], [-24, pin(display, 'D')[1]], pin(display, 'D'));
					for (const [bit, branch] of branches.entries())
						if (bit < 3) join(board, "BIT" + bit, branch);
						else add(board, "power", ...branch, 0, { name: "+5V" });
					return [splitter, display];
				}, "BIT0 input, BIT1 input, BIT2 input, PIN1 input");

				// A resistor whose ends lead to a pin at its left and one at its right.
				for (const [label, left, right, limit] of [
					["A resistor from a gate's output back to one's input", ["logic_not", 'A'], ["logic_not", 'Y'], "LEFT output, RIGHT input"],
					["A resistor that feeds a timer at its left", ["timer_tlc555", "Supply"], ["resistor", null], "LEFT output, RIGHT output"],
					["A two-way pin at a resistor's right", ["resistor", null], ["block", "both"], "LEFT input, RIGHT input"],
					["A resistor between two others", ["resistor", null], ["resistor", null], "LEFT input, RIGHT output"]
				])
					made(label, (board) => {
						const middle = add(board, "resistor", 0, 0);
						for (const [[type, name], at, net] of [[left, 0, "LEFT"], [right, 4, "RIGHT"]]) {
							const part = add(board, type === "block" ? five(board) : type, at ? 30 : -30, 10);
							join(board, net, [at, 0], name === null ? parts.terminals(part)[0] : pin(part, name));
						}
						return [middle];
					}, limit);
				made("A gate and a drain on one net, read outside at the left", (board) => {
					named(board, "logic_not", -30, 0, { nets: { A: "NET" } });
					return [named(board, "nmos_2n7000", 0, 0, { nets: { Gate: "NET", Drain: "NET" } })];
				}, "NET output, Source output");
				// The LM741's model has sources of its own, which supply nothing outside it.
				made("A filter before an LM741, with the ground of the two", (board) => {
					const upper = add(board, "resistor", 0, 0);
					const lower = add(board, "capacitor", 4, 0, 1);
					join(board, "IN", [0, 0]);
					named(board, "opamp_lm741", 20, 0, { nets: { "+ input": "FILTERED" } });
					join(board, "FILTERED", [4, 0]);
					wire(board, [4, 4], [4, 10]);
					add(board, "resistor", 4, 10);
					return [upper, lower, add(board, "ground", 4, 4)];
				}, "FILTERED output, GND ground, IN input");

				made("A timer's supply without a name", (board) => {
					const chip = named(board, "timer_tlc555", 0, 0, { nets: { Supply: null } });
					const [x, y] = pin(chip, "Supply");
					wire(board, [x, y], [x, y - 10]);
					add(board, "resistor", x, y - 10);
					return [chip];
				}, "Control output, Discharge output, Ground ground, Output output, Reset input, Supply power, Threshold input, Trigger input");
				made("Nets named PIN1, VCC and GND inside", (board) => {
					const taken = [];
					// A pair of resistors for each, with the name between them.
					for (const [index, name] of ["PIN1", "VCC", "GND"].entries()) {
						const y = 10 * index;
						taken.push(add(board, "resistor", 0, y), add(board, "resistor", 4, y), add(board, "net_label", 4, y, 0, { name: name }));
						for (const x of [-10, 8]) {
							wire(board, x < 0 ? [-6, y] : [8, y], x < 0 ? [0, y] : [12, y]);
							if (index) add(board, "resistor", x < 0 ? x : 12, y);
						}
					}
					add(board, "dc_voltage", -6, 0, 1);
					add(board, "ground", 12, 0);
					return taken;
				}, "GND_2 ground, PIN2 input, PIN3 output, PIN4 input, PIN5 output, VCC_2 power");
				made("A net with one name inside and another outside", (board) => {
					const middle = add(board, "resistor", 0, 0);
					join(board, "OUTSIDE", [-4, 0]);
					wire(board, [-4, 0], [0, 0]);
					join(board, "FAR", [4, 0]);
					return [middle, add(board, "net_label", 0, 0, 0, { name: "INSIDE" })];
				}, "FAR output, INSIDE input");

				// Inside a block: all of its parts but the ports; and a resistor whose ports are drawn the wrong way round.
				const inner = (project, path, ids) => {
					blocks.bind(project.blocks);
					const sheet = blocks.sheet(project, path);
					const chosen = new Set(ids);
					for (const part of ids ? [] : sheet.parts) chosen.add(part.id);
					return blocks.make(project, sheet, path, chosen);
				};
				said("All of a NAND gate in the example Half adder", inner(circuit.example("half_adder"), "X5", null), "A input, B input, GND ground, VDD power, Y output");
				const wrong = circuit.empty();
				add(wrong, define(wrong, "B1", "Wrong way round", (sheet) => {
					add(sheet, "resistor", 0, 0);
					port(sheet, "OUT", "output", 0, 0);
					port(sheet, "IN", "input", 4, 0);
				}), 0, 0);
				said("A resistor whose input is at its right", inner(wrong, "X1", ["R1"]), "IN input, OUT output");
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
			title: "An instance gives values",
			about: "As a file, a script or a sweep has it. A divider of 1 kΩ and 2 kΩ in a block, two of them in another block, and that one twice. A value set on the outermost instance wins over what the instance inside it says, which wins over the block's: each output is the closed form of its own resistors. Setting a value back to the block's removes it. An override of a part or a value that is no longer there goes when the block changes (prune), and one that a file gives wrongly is left out, and said.",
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
			id: "blocks_own",
			group: "Blocks",
			title: "An edit in a block changes that one alone",
			about: "In the example of three stages, each a block that holds another. Before what is in X2 is edited, X2 gets its block for itself: the netlist stays as it was, element for element, and a part of X2 that was in hand stays X2's. What is changed in it then, and further in, changes there alone. Where an instance has its block for itself already nothing changes, nor for a path that leads nowhere. One of the tool's own blocks gets another id even then, so that the picker's is as it was, and in a gate nothing can be edited.",
			run: () => {
				const checks = [];
				const project = circuit.read(copy(circuit.example("blocks"))).document;
				const elements = () => JSON.stringify(circuit.compile(project).netlist.elements);
				// Which instances have one definition.
				const shared = () => {
					const found = new Map();
					for (const path of ["X1", "X2", "X3", "X1.X1", "X2.X1", "X3.X1"]) {
						const { id } = blocks.at(project, path);
						found.set(id, (found.has(id) ? found.get(id) + '=' : '') + path);
					}
					return Array.from(found.values()).join(", ");
				};
				const part_of = (path, id) => circuit.part({ parts: blocks.parts_at(project, path) }, id);
				const values = (id) => {
					const list = [];
					for (const part of circuit.compile(project).whole.parts)
						if (part.id.endsWith(id)) list.push(part.id + '=' + (part.values.resistance || part.values.capacitance));
					return list.join(' ');
				};
				const before = elements();
				const held = part_of("X2", "U1");
				const sheet = blocks.sheet(project, "X2");
				checks.push(same("Which are the same as it is read", shared(), "X1=X2, X3, X1.X1=X2.X1, X3.X1"));
				blocks.own(project, "X2");
				checks.push(same("Before an edit in X2", shared(), "X1, X2, X3, X1.X1=X2.X1, X3.X1"), same("The same netlist", elements() === before, true), same("Its new type is there at once", Boolean(parts.types[circuit.part(project, "X2").type]), true));
				checks.push(same("The op-amp that was in hand is still X2's, and X1's another", [part_of("X2", "U1") === held, part_of("X1", "U1") === held].join(), "true,false"), same("So are the lists of its sheet", sheet.parts === blocks.parts_at(project, "X2") && sheet.block === blocks.at(project, "X2").id, true));
				held.y += 10;
				checks.push(same("Moved in X2, how much farther down it is than in X1", part_of("X2", "U1").y - part_of("X1", "U1").y, 10));
				blocks.own(project, "X1.X1");
				checks.push(same("Before one in X1.X1", shared(), "X1, X2, X3, X1.X1, X2.X1, X3.X1"));
				part_of("X1.X1", "R1").values.resistance = 4700;
				checks.push(same("R1 of X1.X1 alone is another", values(".X1.R1"), "X1.X1.R1=4700 X2.X1.R1=1000 X3.X1.R1=1000"), same("C1 of X3 is still its own", values(".X1.C1"), "X1.X1.C1=1e-7 X2.X1.C1=1e-7 X3.X1.C1=2.2e-7"));
				const now = JSON.stringify(project);
				for (const path of ['', "X3.X1", "X3", "X9", "X1.U1"]) blocks.own(project, path);
				checks.push(same("Where each is its own already, and nowhere", JSON.stringify(project) === now, true));
				const read = circuit.read(JSON.parse(now));
				const names = [];
				for (const path of ["X1", "X2", "X3", "X1.X1", "X2.X1", "X3.X1"]) names.push(blocks.at(read.document, path).name);
				checks.push(same("Notes when it is read", read.notes.join(' ') || "none", "none"), same("The same circuit", JSON.stringify(read.document) === now, true), same("Their names", names.join(", "), "Stage, Stage, Stage, Low-pass, Low-pass, Low-pass"));

				// One of the tool's own, and the gates in it.
				const tools = circuit.empty();
				const adder = blocks.import(tools, "library:full_adder");
				blocks.bind(tools.blocks);
				add(tools, adder, 0, 0);
				blocks.own(tools, "X1.X1.U1");
				const [first] = tools.parts;
				checks.push(same("The tool's own, the only one", [blocks.of(tools, first).name, blocks.at(tools, "X1.X1").name, first.type === "block:full_adder", tools.blocks.length].join(", "), "Full adder, Half adder, false, 3"));
				circuit.part({ parts: blocks.parts_at(tools, "X1") }, "U1").x += 1;
				const again = blocks.import(tools, "library:full_adder");
				blocks.bind(tools.blocks);
				checks.push(same("The picker's is as it was", [again, blocks.kinds(tools).get("full_adder") === blocks.kinds(tools).get(blocks.id_of(first.type))].join(", "), "block:full_adder, false"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "blocks_own_sheets",
			group: "Blocks",
			title: "What is put into a block, and made in it",
			about: "The example of three stages again. A copy of X3 that goes into X3 itself has in it what X3 had before, and no more than that. A block that is made of the parts in X2 is in X2 alone, and X1, which was the same, stays as it was. An undo puts other lists in the place of the circuit's, and the sheet of a block has those then.",
			run: () => {
				const checks = [];
				const open = () => circuit.read(copy(circuit.example("blocks"))).document;
				// The parts that are simulated for an instance, by what follows its path.
				const inside = (project, path) => {
					const list = [];
					for (const part of circuit.compile(project).whole.parts)
						if (part.id.startsWith(path + '.') && !["port", "ground"].includes(part.type)) list.push(part.id.slice(path.length + 1));
					return list.sort().join(' ');
				};
				const project = open();
				const coming = Object.assign(copy(circuit.part(project, "X3")), { id: "X9" });
				blocks.own(project, "X3", [coming]);
				checks.push(same("Before a copy of X3 goes into it, X3 is another block than the copy", blocks.at(project, "X3") === blocks.of(project, coming), false));
				blocks.parts_at(project, "X3").push(coming);
				blocks.bind(project.blocks);
				checks.push(same("What is in X3 then", inside(project, "X3"), "U1 X1.C1 X1.R1 X9.U1 X9.X1.C1 X9.X1.R1"));

				const making = open();
				const { part, problem } = blocks.make(making, blocks.sheet(making, "X2"), "X2", new Set(["X1", "U1"]));
				checks.push(same("A block made in X2", problem || "made", "made"));
				const ids = new Set();
				for (const { id } of making.blocks) ids.add(id);
				checks.push(same("Blocks with one id", making.blocks.length - ids.size, 0), same("What is in X1", inside(making, "X1"), "U1 X1.C1 X1.R1"), same("What is in X2", inside(making, "X2"), part.id + ".U1 " + part.id + ".X1.C1 " + part.id + ".X1.R1"));

				const undone = open();
				const sheet = blocks.sheet(undone, "X2");
				Object.assign(undone, copy({ parts: undone.parts, blocks: undone.blocks }));
				blocks.bind(undone.blocks);
				checks.push(same("The lists of the sheet of X2 after an undo", sheet.parts === blocks.parts_at(undone, "X2"), true));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "blocks_own_all",
			group: "Blocks",
			title: "An edit of all that is in a block",
			about: "Two pairs of two dividers each, one more divider beside them, and all are the same: a change of every divider's R1 in the first pair, as its level is set for all of a kind. The first pair gets a block for itself, and its two dividers one together, so they stay the same and are written down once; the others keep theirs. For the whole circuit nothing is told apart.",
			run: () => {
				const checks = [];
				const make = () => {
					const project = circuit.empty();
					const divider = define(project, "B1", "Divider", (sheet) => {
						port(sheet, "IN", "input", 0, 0);
						add(sheet, "resistor", 0, 0);
						port(sheet, "OUT", "output", 4, 0);
					});
					const pair = define(project, "B2", "Pair", (sheet) => {
						for (let index = 0; index < 2; index++) add(sheet, divider, 10, 10 * index);
					});
					for (let index = 0; index < 2; index++) add(project, pair, 0, 20 * index);
					add(project, divider, 0, 40);
					return project;
				};
				const paths = ["X1", "X2", "X1.X1", "X1.X2", "X2.X1", "X2.X2", "X3"];
				const shared = (project) => {
					const found = new Map();
					for (const path of paths) {
						const { id } = blocks.at(project, path);
						found.set(id, (found.has(id) ? found.get(id) + '=' : '') + path);
					}
					return Array.from(found.values()).join(", ");
				};
				// Every divider's R1 becomes 2 kΩ in what a path leads to.
				const change = (project, path, where = paths) => {
					const chosen = new Set();
					for (const block of project.blocks)
						for (const part of block.parts)
							if (part.type === "resistor") chosen.add(part);
					blocks.own_all(project, path, chosen);
					for (const part of chosen) part.values.resistance = 2000;
					const list = [];
					for (const inside of where)
						if (blocks.at(project, inside).name === "Divider") list.push(inside + '=' + circuit.part({ parts: blocks.parts_at(project, inside) }, "R1").values.resistance);
					return list.join(' ');
				};
				const first = make();
				checks.push(same("As it is", shared(first), "X1=X2, X1.X1=X1.X2=X2.X1=X2.X2=X3"));
				checks.push(same("Changed in X1", change(first, "X1"), "X1.X1=2000 X1.X2=2000 X2.X1=1000 X2.X2=1000 X3=1000"), same("Which are the same now", shared(first), "X1, X2, X1.X1=X1.X2, X2.X1=X2.X2=X3"));
				const whole = make();
				checks.push(same("Changed in the whole circuit", change(whole, ''), "X1.X1=2000 X1.X2=2000 X2.X1=2000 X2.X2=2000 X3=2000"), same("Which are the same then", shared(whole), "X1=X2, X1.X1=X1.X2=X2.X1=X2.X2=X3"));
				const one = make();
				checks.push(same("Changed in X1.X2 alone", change(one, "X1.X2"), "X1.X1=1000 X1.X2=2000 X2.X1=1000 X2.X2=1000 X3=1000"));
				// One level more: two that hold two pairs each.
				const deep = make();
				const pairs = define(deep, "B3", "Two pairs", (sheet) => {
					for (let index = 0; index < 2; index++) add(sheet, "block:B2", 30, 10 * index);
				});
				for (let index = 0; index < 2; index++) add(deep, pairs, 0, 60 + 20 * index);
				checks.push(same("Changed in X4, which holds two pairs", change(deep, "X4", ["X4.X1.X1", "X4.X1.X2", "X4.X2.X1", "X5.X1.X1", "X5.X2.X2", "X1.X1", "X3"]), "X4.X1.X1=2000 X4.X1.X2=2000 X4.X2.X1=2000 X5.X1.X1=1000 X5.X2.X2=1000 X1.X1=1000 X3=1000"));
				checks.push(same("Its pairs are still the same, and so are their dividers", [blocks.at(deep, "X4.X1") === blocks.at(deep, "X4.X2"), blocks.at(deep, "X4.X1.X1") === blocks.at(deep, "X4.X2.X2")].join(), "true,true"));
				// The tool's own stay the picker's under their ids.
				const tools = circuit.empty();
				const adder = blocks.import(tools, "library:full_adder");
				blocks.bind(tools.blocks);
				add(tools, adder, 0, 0);
				blocks.own_all(tools, '', new Set(blocks.parts_at(tools, "X1.X1")));
				const own_ids = [];
				for (const path of ["X1", "X1.X1"]) own_ids.push(["full_adder", "half_adder"].includes(blocks.at(tools, path).id));
				checks.push(same("A full adder with its half adders: under the ids of the tool's own", own_ids.join(), "false,false"), same("Its half adders are still the same", blocks.at(tools, "X1.X1") === blocks.at(tools, "X1.X2"), true));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "blocks_kinds",
			group: "Blocks",
			title: "Which blocks are exactly the same",
			about: "Definitions with the same name and the same in them are one kind, whatever their ids and those of the blocks inside, and whatever was measured of them. Another name, another place of a part, another value further in, or other test vectors make another. The picker has one of each kind, the tool's own first.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const divider = (value) => (sheet) => {
					port(sheet, "IN", "input", 0, 0);
					add(sheet, "resistor", 0, 0, 0, { values: { resistance: value } });
					port(sheet, "OUT", "output", 4, 0);
				};
				const holder = (type) => (sheet) => {
					add(sheet, type, 10, 0);
				};
				const inner = [define(project, 'A', "Divider", divider(1000)), define(project, 'B', "Divider", divider(1000)), define(project, 'C', "Divider", divider(2000)), define(project, 'D', "Other", divider(1000))];
				for (const [index, type] of inner.entries()) define(project, 'H' + index, "Holder", holder(type));
				const groups = () => {
					const found = new Map();
					for (const [id, kind] of blocks.kinds(project)) found.set(kind, (found.has(kind) ? found.get(kind) + '=' : '') + id);
					return Array.from(found.values()).join(", ");
				};
				checks.push(same("Four blocks, and four that hold one of them", groups(), "A=B, C, D, H0=H1, H2, H3"), same("Those that are as B is", blocks.alike(project, 'B').join(), "A,B"));
				// The definition of one kind stands for the others in the order that they are in.
				const types = [];
				for (const type of blocks.listed())
					if (!type.startsWith(blocks.library_prefix)) types.push(blocks.id_of(type));
				checks.push(same("What the picker has of them", types.join(), "A,C,D,H0,H2,H3"));
				project.blocks.reverse();
				checks.push(same("With those that hold others before them", groups(), "H3, D, H2, C, H1=H0, B=A"));
				project.blocks.reverse();
				blocks.find(project, 'B').checks = { gate: { print: 'x', passed: true } };
				checks.push(same("With a check of B", groups(), "A=B, C, D, H0=H1, H2, H3"));
				blocks.find(project, 'B').vectors = "IN | OUT\n0 | 0\n";
				checks.push(same("With test vectors of B", groups(), "A, B, C, D, H0, H1, H2, H3"));
				delete blocks.find(project, 'B').vectors;
				blocks.find(project, 'B').parts[1].y += 1;
				checks.push(same("With a part of B moved", groups(), "A, B, C, D, H0, H1, H2, H3"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "blocks_colors",
			group: "Blocks",
			title: "The color of a block's border",
			about: "Six digits, or three as a style sheet may have them; anything else in a file is left out, with a note. It is one block's own, as its name is: a copy has it, in the circuit and by the clipboard, blocks that differ in it alone are two for the picker, whose picture of each shows it, and undo's text has it. The panel offers those that the other blocks have, at any depth. The netlist, and what timing tables and the checks of levels are of, are the same with it.",
			run: () => {
				const checks = [];
				const cleaned = [];
				for (const color of ["#e2a04a", "#E2A04A", " #abc ", "#e2a04", "#e2a04a80", "e2a04a", "orange", '', 5, null, {}]) cleaned.push(blocks.clean_color(color));
				checks.push(same("How it is kept", cleaned.join(' '), "#e2a04a #e2a04a #aabbcc        "));

				const file = copy(circuit.example("blocks"));
				const [low_pass, stage] = file.blocks;
				stage.color = "#74ABE0";
				low_pass.color = "blue";
				file.blocks[2].color = null;
				const { document: project, notes } = circuit.read(file);
				checks.push(same("Read", [blocks.at(project, "X1").color, blocks.at(project, "X1.X1").color, blocks.at(project, "X3").color].join(), "#74abe0,,"));
				checks.push(same("The note", notes.join(' '), "The colors of these blocks' borders were not written as #rrggbb and were left out: Low-pass."));
				const again = circuit.read(JSON.parse(circuit.file("Again", project)));
				checks.push(same("Saved and read again", JSON.stringify(again.document) === JSON.stringify(project) && !again.notes.length, true));

				// Nothing in the circuit goes by it.
				const plain = circuit.read(copy(circuit.example("blocks"))).document;
				const of_it = (document) => JSON.stringify([circuit.compile(document).netlist, lookup("GateBlocks").print(document, blocks.at(document, "X1")), lookup("Levels").print(document, blocks.at(document, "X1"), "gate")]);
				const [with_it, without_it] = [of_it(project), of_it(plain)];
				checks.push(same("The same netlist, and the same for what is measured of it", with_it === without_it && with_it.length > 1000, true));

				// One of two that are the same.
				blocks.bind(plain.blocks);
				const alike = () => blocks.kinds(plain).get(blocks.at(plain, "X1").id) === blocks.kinds(plain).get(blocks.at(plain, "X2").id);
				const before = alike();
				const parted = [blocks.own(plain, "X2"), blocks.own(plain, "X2")];
				blocks.at(plain, "X2").color = "#e2a04a";
				checks.push(same("X2 gets its block for itself once", parted.join(), "true,false"), same("X1 has no color from it", String(blocks.at(plain, "X1").color), "undefined"), same("The same as X2 before, and with its color", [before, alike()].join(), "true,false"));
				const colors = [];
				for (const type of blocks.listed())
					if (!type.startsWith(blocks.library_prefix) && parts.types[type].label === "Stage") colors.push(/stroke="(#[0-9a-f]{6})"/.exec(parts.icon(type)) ? "colored" : "plain");
				checks.push(same("Stage in the picker, X1's, X3's and X2's", colors.join(), "plain,plain,colored"));
				const x2 = circuit.part(plain, "X2");
				checks.push(same("Of a part", [blocks.color_of(x2), blocks.color_of(circuit.part(plain, "X1")), blocks.color_of(circuit.part(plain, "R1"))].join(), "#e2a04a,,"));

				// A copy, in the circuit and in another one.
				const text = clipboard.text(clipboard.take(plain, new Set(["X2"])), "A circuit");
				const { document: target } = circuit.read({ format: circuit.format, version: circuit.version, parts: [{ id: "X7", type: "resistor", x: 0, y: 0 }] });
				const brought = clipboard.adopt(target, clipboard.read(text).fragment);
				const copied = [];
				for (const { name, color } of brought.blocks) copied.push(name + ' ' + color);
				checks.push(same("Pasted into another circuit", copied.join(), "Low-pass undefined,Stage #e2a04a"));
				blocks.bind(plain.blocks);
				const here = clipboard.adopt(plain, clipboard.read(text).fragment);
				checks.push(same("Pasted beside it, the same block", [here.blocks.length, here.fragment.parts[0].type === x2.type].join(), plain.blocks.length + ",true"));

				// Those that the other blocks have.
				blocks.bind(plain.blocks);
				for (const [path, color] of [["X3", "#86c39a"], ["X3.X1", "#e2a04a"], ["X1.X1", "#ad9ae0"]]) {
					blocks.own(plain, path);
					blocks.at(plain, path).color = color;
				}
				const offered = (path) => {
					const list = [];
					for (const { color, ids } of blocks.colors(plain, path)) list.push(color + ": " + ids.join('+'));
					return list.join(", ");
				};
				checks.push(same("Offered to X1", offered("X1"), "#e2a04a: X2+X3.X1, #ad9ae0: X1.X1, #86c39a: X3"), same("Offered to X2", offered("X2"), "#ad9ae0: X1.X1, #86c39a: X3, #e2a04a: X3.X1"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "blocks_unused",
			group: "Blocks",
			title: "What goes with a block that is deleted",
			about: "Blocks that were a deleted part's alone, with what is in them. Where the picker has another of the same name, one that an edit made this part's own goes with it. The last one of a name stays, to be placed again, and with it what it holds. One of the tool's own goes, as the picker has that anyway. What other parts use stays.",
			run: () => {
				const checks = [];
				const divider = (value) => (sheet) => {
					port(sheet, "IN", "input", 0, 0);
					add(sheet, "resistor", 0, 0, 0, { values: { resistance: value } });
					port(sheet, "OUT", "output", 4, 0);
				};
				const left = (project, ...ids) => {
					const gone = [];
					const kept = [];
					for (const part of project.parts) (ids.includes(part.id) ? gone : kept).push(part);
					project.parts = kept;
					blocks.drop_unused(project, gone);
					blocks.bind(project.blocks);
					const list = [];
					for (const { id } of project.blocks) list.push(id);
					return list.join() || "none";
				};
				const project = circuit.empty();
				const types = [define(project, 'A', "Divider", divider(1000)), define(project, 'B', "Divider", divider(2000))];
				for (const [index, type] of types.slice().entries())
					types.push(define(project, 'H' + index, "Holder", (sheet) => {
						add(sheet, type, 10, 0);
					}));
				for (const type of types) add(project, type, 0, 0);
				checks.push(same("X2, whose block is also in X4", left(project, "X2"), "A,B,H0,H1"), same("X4, one of two holders, with the divider in it", left(project, "X4"), "A,H0"), same("X1, whose block is also in X3", left(project, "X1"), "A,H0"), same("X3, the last holder", left(project, "X3"), "A,H0"));
				const tools = circuit.empty();
				const adder = blocks.import(tools, "library:full_adder");
				blocks.bind(tools.blocks);
				for (let index = 0; index < 2; index++) add(tools, adder, 0, 0);
				blocks.own(tools, "X1");
				checks.push(same("Of two full adders the one that was changed", left(tools, "X1"), "half_adder,full_adder"), same("And the other", left(tools, "X2"), "none"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "blocks_settle",
			group: "Blocks",
			title: "Values that a file has an instance give",
			about: "In a file an instance may give the parts inside it values. Once it is read they are where those parts are, in a definition of that instance: the netlist is the same, element for element, instances that give the same values have one definition, and what is in it can be edited like any other. What was checked of a block that holds such an instance still counts, as its circuit is the same, and no longer of one whose values are others now.",
			run: () => {
				const checks = [];
				for (const [label, project] of [["Nested low-passes", nested()], ["Op-amps and potentiometers", chips()]]) {
					const before = JSON.stringify(circuit.compile(project).netlist);
					const read = circuit.read(copy(project)).document;
					const giving = [];
					for (const sheet of [read].concat(read.blocks))
						for (const part of sheet.parts)
							if (part.overrides) giving.push(part.id);
					checks.push(same(label + ": the same netlist", JSON.stringify(circuit.compile(read).netlist) === before, true), same(label + ": instances that give values, after reading", giving.join() || "none", "none"));
				}
				const project = circuit.empty();
				const divider = define(project, "B1", "Divider", (sheet) => {
					port(sheet, "IN", "input", 0, 0);
					add(sheet, "resistor", 0, 0);
					add(sheet, "resistor", 0, 4);
					port(sheet, "OUT", "output", 4, 0);
				});
				const pair = define(project, "B2", "Pair", (sheet) => {
					add(sheet, divider, 10, 0);
					add(sheet, divider, 10, 10, 0, { overrides: { "R1.resistance": 3000 } });
				});
				for (const overrides of [null, { "X1.R1.resistance": 5000, "X2.R1.resistance": 6000 }, { "X2.R1.resistance": 6000, "X1.R1.resistance": 5000 }, { "X2.R2.resistance": 7000 }]) add(project, pair, 0, 0, 0, overrides ? { overrides: overrides } : {});
				blocks.settle(project);
				const list = [];
				for (const outer of ["X1", "X2", "X3", "X4"])
					for (const inner of ["X1", "X2"]) {
						const { parts: inside } = blocks.at(project, outer + '.' + inner);
						list.push(circuit.part({ parts: inside }, "R1").values.resistance / 1000 + '/' + circuit.part({ parts: inside }, "R2").values.resistance / 1000);
					}
				checks.push(same("R1 and R2 of eight dividers, in kΩ", list.join(' '), "1/1 3/1 5/1 6/1 5/1 6/1 1/1 3/7"));
				checks.push(same("Two that give the same, in another order, have one definition", [project.parts[1].type === project.parts[2].type, project.parts[1].type === project.parts[0].type].join(), "true,false"));
				const dotted = circuit.empty();
				const single = define(dotted, "B1", "Divider", (sheet) => {
					add(sheet, "resistor", 0, 0);
				});
				const couple = define(dotted, "B2", "Pair", (sheet) => {
					add(sheet, single, 10, 0).id = "X1";
					add(sheet, single, 10, 10).id = "X1.X2";
				});
				add(dotted, couple, 0, 0, 0, { overrides: { "X1.X2.R1.resistance": 8000 } });
				blocks.settle(dotted);
				const resistances = [];
				for (const holder of blocks.at(dotted, "X1").parts) resistances.push(blocks.of(dotted, holder).parts[0].values.resistance);
				checks.push(same("Of X1 and X1.X2 in one block, a value for the second", resistances.join(), "1000,8000"));

				// Checks. A holder of a full adder whose chip's times it gives, and a full adder that gives its own.
				const levels = lookup("Levels");
				const checked = circuit.empty();
				const adder = blocks.import(checked, "library:full_adder");
				blocks.bind(checked.blocks);
				const holder = define(checked, "B1", "Holder", (sheet) => {
					add(sheet, adder, 0, 0, 0, { overrides: { "U1.timing": "maximum" } });
				});
				const plain = add(checked, adder, 0, 0);
				const own = add(checked, adder, 0, 20, 0, { overrides: { "U1.timing": "maximum" } });
				add(checked, holder, 0, 40);
				const block = blocks.find(checked, "B1");
				block.checks = { switch: { print: levels.print(checked, block, "switch"), passed: true } };
				const states = () => {
					const told = [];
					for (const one of [block, blocks.of(checked, plain), blocks.of(checked, own)]) told.push(levels.state(checked, one, "switch").state);
					return told.join(", ");
				};
				checks.push(same("Checks of the holder, a full adder, and that of the one that gives values", states(), "passed, passed, passed"));
				blocks.settle(checked);
				checks.push(same("The same once the values are in their places", states(), "passed, passed, old"));

				// Timing tables: a gate that is another one with a resistor of its own, and has tables as that one's are.
				const tables = lookup("GateBlocks");
				const timed = circuit.empty();
				const nor = blocks.import(timed, "library:rtl_nor");
				blocks.bind(timed.blocks);
				define(timed, "B1", "Holder", (sheet) => {
					for (const [index, { name, direction }] of blocks.pins(blocks.find(timed, "rtl_nor")).entries()) port(sheet, name, direction, 40, 10 * index);
					add(sheet, nor, 0, 0, 0, { overrides: { "R1.resistance": 1000 } });
				});
				const around = blocks.find(timed, "B1");
				around.timing = Object.assign(copy(blocks.find(timed, "rtl_nor").timing), { print: tables.print(timed, around) });
				add(timed, "block:B1", 0, 0);
				blocks.settle(timed);
				checks.push(same("Its tables are still of its circuit", around.timing.print === tables.print(timed, around), true), same("And that has its value", circuit.part({ parts: blocks.at(timed, "X1.X1").parts }, "R1").values.resistance, 1000));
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
				checks.push(near("Power of an adder in a circuit of logic alone, which has no elements to read", probed(solve(adders), { id: "P1", kind: "power", part: "X1" }), 0, 0, "watt"));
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
			about: "A circuit with blocks inside blocks comes back from its file as it was written, once the values that instances give are in their places. What a file gives wrongly is repaired and said: a block that holds itself, by way of another too, loses the instance; an instance of a block that is not there is left out; two blocks with one id are told apart; a port on the circuit itself and a part on a breadboard inside a block are put right. A file from before version 7 opens with no blocks.",
			run: () => {
				const checks = [];
				for (const [label, project, giving] of [["Nested low-passes", nested(), true], ["CMOS inverters", gates(), false], ["Op-amps and potentiometers", chips(), true]]) {
					const read = circuit.read(copy(project));
					// The values that instances give are in their places from then on (blocks_settle).
					const text = JSON.stringify(giving ? read.document : project);
					checks.push(same(label + ": repairs", read.notes.join(' ') || "none", "none"));
					checks.push(same(label + ": the same file", JSON.stringify(circuit.read(JSON.parse(text)).document) === text, true));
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
				const ids = new Set();
				const names = new Set();
				for (const block of told.document.blocks) {
					ids.add(block.id);
					names.add(block.name);
				}
				checks.push(same("Blocks with one id, each with its own", ids.size, told.document.blocks.length), same("Their names", Array.from(names).sort().join(", "), "Another, Low-pass, Two low-passes"));
				// A name that two blocks have means one where they are exactly the same.
				for (const [label, resistance, wanted] of [["are the same", 1000, "R1=1000"], ["differ", 2000, "none"]]) {
					const named = circuit.empty();
					for (const [index, value] of [1000, resistance].entries())
						define(named, 'B' + (index + 1), "Divider", (sheet) => {
							add(sheet, "resistor", 0, 0, 0, { values: { resistance: value } });
						});
					add(named, "block:B1", 0, 0).type = "Divider";
					const list = [];
					for (const { id, values } of circuit.read(copy(named)).document.parts.length ? blocks.parts_at(circuit.read(copy(named)).document, "X1") : []) list.push(id + '=' + values.resistance);
					checks.push(same("An instance of Divider, where two blocks of that name " + label, list.join() || "none", wanted));
				}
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
			about: "X1 of the nested low-passes, copied as text and pasted into an empty project: both definitions come along, and it is simulated as in the first. Pasted again, it uses the definitions that are there. Into a project where another block has the id B1, that one stays and the new one gets an id of its own, in the blocks that hold it too. Into the very block that it is a copy of it goes as well, as that was then, and what is changed in there afterwards changes nothing in the copy that is at hand for the next paste. A block of the tool's library becomes a definition of the project once, however often it is placed.",
			run: () => {
				const checks = [];
				const source = nested();
				const taken = clipboard.text(clipboard.take(source, new Set(["X1"])), "A circuit");
				const into = (project) => {
					const fragment = clipboard.read(taken).fragment;
					const adopted = clipboard.adopt(project, fragment);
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
				checks.push(same("Definitions in an empty project", names(empty), "B1 Low-pass, B3 Low-pass, B2 Two low-passes"));
				into(empty);
				checks.push(same("After a second paste", names(empty) + "; " + empty.parts.length + " instances", "B1 Low-pass, B3 Low-pass, B2 Two low-passes; 2 instances"));
				const other = circuit.empty();
				define(other, "B1", "Divider", (sheet) => {
					port(sheet, "IN", "input", 0, 0);
					add(sheet, "resistor", 0, 0, 0, { values: { resistance: 47 } });
					port(sheet, "OUT", "output", 4, 0);
				});
				into(other);
				checks.push(same("Where another block has the id B1", names(other), "B1 Divider, B1_2 Low-pass, B3 Low-pass, B2 Two low-passes"));
				const compiled = circuit.compile(circuit.read(copy(other)).document);
				const values = [];
				for (const part of compiled.whole.parts)
					if (part.type === "resistor") values.push(part.id + '=' + part.values.resistance);
				checks.push(same("Its resistors", values.join(' '), "X1.X1.R1=1000 X1.X2.R1=1000"));
				checks.push(same("The project it came from", names(source), "B1 Low-pass, B2 Two low-passes"));
				// As it is once it was read, X1's block is the one that the copy is of.
				const home = circuit.read(copy(source)).document;
				const drawn = (path) => {
					const list = [];
					for (const part of blocks.parts_at(home, path)) list.push(part.id + ' ' + part.x + ' ' + part.y + (blocks.is(part) ? ' ' + blocks.of(home, part).name : ''));
					return list.join(", ");
				};
				const before = drawn("X1");
				const sheet = blocks.sheet(home, "X1");
				const inside = clipboard.adopt(sheet, clipboard.read(taken).fragment);
				checks.push(same("Blocks that come with it into where it is from", inside.blocks.length - home.blocks.length, 0));
				home.blocks = inside.blocks;
				blocks.own(home, "X1", inside.fragment.parts);
				const { ids: [pasted], copy: held } = clipboard.place(sheet, inside.fragment, [0, 60]);
				blocks.refresh(home);
				checks.push(same("Into the block that it is a copy of", pasted, "X3"), same("What is in it there", drawn("X1.X3") === before, true), same("And in X1 now", drawn("X1") === before + ", X3 10 60 Two low-passes", true), same("In X2", drawn("X2") === before, true));
				checks.push(same("The parts that are simulated: five in each of the three, and two outside", circuit.compile(home).whole.parts.length, 3 * 5 + 2));
				const kept = JSON.stringify(held);
				blocks.own(home, "X1.X3.X1");
				circuit.part({ parts: blocks.parts_at(home, "X1.X3.X1") }, "R1").values.resistance = 1;
				const needed = [];
				for (const { type } of held.parts)
					for (const { id, name } of held.blocks)
						if (type === blocks.type_of(id)) needed.push(name);
				checks.push(same("The copy at hand, after an edit in what was pasted", JSON.stringify(held) === kept, true), same("The block that it needs is in it", needed.join(), "Two low-passes"));
				blocks.bind([]);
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
