/*
	circuit_simulator: tests of net names and notes (roadmap step 2.4), run by run.js in Node.

	The twin: the example Net names and notes, joined only by power symbols and net labels, and its wired twin, the same
	parts joined by wires instead, must give the same netlist and simulate the same, bit for bit, with the switch
	closing on the way; the wires both have carry the same currents. A power symbol that no source drives is reported,
	and one that a source reaches, through any parts, is not. The checks of names: lone markers, a part whose end
	reaches only a label, names that differ only in case or spaces, ground's names on a net that is not ground, and net
	names in Topology's messages. Wire currents through names and ground symbols. Files: names and notes are kept, and
	what is wrong with them is repaired with a note. The picker's search reads names, and copy, paste, move and turn keep names and
	carry notes.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const topology = lookup("Topology");
	const library = lookup("Library");
	const clipboard = lookup("Clipboard");
	const wiring = lookup("Wiring");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, value, expected);

	/*
		A board as a file opens it: items are parts { id, type, x, y, rotation, values, name } (values over the type's
		defaults) and wires { id, points }.
	*/
	const board = (items, notes = []) => {
		const document = circuit.empty();
		for (const item of items) {
			if (item.points) {
				document.wires.push({ id: item.id, points: item.points });
				continue;
			}
			const part = { id: item.id, type: item.type, x: item.x, y: item.y, rotation: item.rotation || 0, values: Object.assign(parts.create(item.type, 0, 0, []).values, item.values || {}) };
			if (item.name !== undefined) part.name = item.name;
			document.parts.push(part);
		}
		document.notes = notes;
		return circuit.read(JSON.parse(JSON.stringify(document))).document;
	};
	// The example Net names and notes as it opens, and its wired twin: no net label or power symbol, wires in their place.
	const labeled = () => circuit.read(JSON.parse(JSON.stringify(circuit.example("names")))).document;
	const wired = () => {
		const document = labeled();
		document.parts = document.parts.filter((part) => !parts.types[part.type].named);
		document.wires.push({ id: "W7", points: [[10, 4], [20, 4]] }, { id: "W8", points: [[23, 10], [28, 10], [28, 8]] });
		return circuit.read(JSON.parse(JSON.stringify(document))).document;
	};
	// Structural check as the page runs it, with names.
	const checked = (document) => {
		const compiled = circuit.compile(document);
		const check = topology.check(compiled.netlist, { names: circuit.node_texts(compiled) });
		return { errors: check.errors, warnings: check.warnings.concat(compiled.name_warnings) };
	};
	// Part currents at the DC operating point, as flows needs them: Map(part id -> { current }).
	const readings = (compiled) => {
		const engine = new engine_class(compiled.netlist, {});
		const operating = engine.operating_point();
		const result = new Map();
		for (const [id, elements] of compiled.part_elements) result.set(id, { current: engine.measure(elements[0].id).current });
		return { ok: operating.ok, message: operating.message, readings: result };
	};
	// The current on each segment of a wire, in order from its first point, along it (Circuit.flows: from a to b), and whether it is determined: "0.5000 mA, 0 mA".
	const wire_flows = (document, compiled, flows, id) => compiled.segments.map((segment, index) => ({ segment: segment, flow: flows.get(index) })).filter((item) => item.segment.wire === id).map((item) => {
		const value = item.flow.current * 1000;
		return (Math.abs(value) < 1e-9 ? '0' : value.toPrecision(4)) + " mA" + (item.flow.determined ? '' : " (not determined)");
	}).join(", ");

	return [
		{
			id: "names_wired_twin",
			group: "Names",
			title: "Joined by names, simulated as if wired",
			about: "The example Net names and notes, whose +5V and MID are joined only by power symbols and net labels, and its wired twin, the same parts with two wires in their place: the same netlist; run with its switch closing at 1 ms to 5 ms, every time point, every probe on every node and the final state are the same, bit for bit; and the wires both have carry the same currents at the operating point with the switch closed.",
			run: () => {
				const a = labeled();
				const b = wired();
				const compiled_a = circuit.compile(a);
				const compiled_b = circuit.compile(b);
				const netlist = JSON.stringify(compiled_a.netlist) === JSON.stringify(compiled_b.netlist);
				const run = (document, compiled) => {
					const simulation = new simulation_class();
					const send = (command) => {
						const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
						return answer ? structuredClone(answer.message, { transfer: answer.transfer }) : null;
					};
					const probes = Array.from(Array(compiled.netlist.node_count).keys(), (node) => ({ id: 'N' + node, node: node }));
					const result = { times: [], values: [], last: null };
					const keep = (snapshot) => {
						result.times.push(...snapshot.sample_times);
						result.values.push(...snapshot.sample_values);
						result.last = snapshot;
					};
					keep(send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: 1e-3 / 240, probes: probes }));
					keep(send({ type: "advance", until: 1e-3, budget: Infinity }));
					send({ type: "switch", id: "S1", closed: true });
					keep(send({ type: "advance", until: 5e-3, budget: Infinity }));
					return result;
				};
				const one = run(a, compiled_a);
				const two = run(b, compiled_b);
				const equal = (x, y) => x.length === y.length && x.every((value, index) => Object.is(value, y[index]));
				const state = (snapshot) => [snapshot.now].concat(Array.from(snapshot.voltages), Array.from(snapshot.measurements));
				const reached = one.last.failure ? one.last.failure.message : one.last.now >= 5e-3 ? "reached" : "stopped short";
				// MID's voltage at the end: C1 charged to the divider's 2.5 V, through R2 and R3 in parallel (5 kΩ, so 0.5 ms).
				const mid = compiled_a.node_of.get(circuit.key(32, 8));
				const final_mid = one.last.voltages[mid];

				// The currents of the wires both boards have, at the operating point with S1 closed.
				const closed = (document) => {
					document.parts.find((part) => part.id === "S1").values.closed = true;
					const compiled = circuit.compile(document);
					const read = readings(compiled);
					return { document: document, compiled: compiled, flows: circuit.flows(compiled, read.readings), read: read };
				};
				const c = closed(labeled());
				const d = closed(wired());
				const wires = ["W1", "W2", "W3", "W4", "W5", "W6"];
				const currents = (side) => wires.map((id) => id + ' ' + wire_flows(side.document, side.compiled, side.flows, id)).join("; ");
				const led = (c.read.readings.get("D1").current * 1000).toPrecision(3) + " mA";
				return [
					check("The same netlist", netlist, netlist ? "same" : "different", "same"),
					same("Run to 5 ms", reached, "reached"),
					check("Time points", equal(one.times, two.times), equal(one.times, two.times) ? one.times.length + ", the same" : "different", "the same"),
					check("Every node's voltage at every time point", equal(one.values, two.values), equal(one.values, two.values) ? one.values.length + " values, the same" : "different", "the same"),
					check("Final state", equal(state(one.last), state(two.last)), equal(state(one.last), state(two.last)) ? "the same" : "different", "the same"),
					check("MID at 5 ms: charged to 2.5 V", Math.abs(final_mid - 2.5) < 1e-3, final_mid.toPrecision(6) + " V", "2.5 V ± 1 mV"),
					same("LED current with S1 closed, as the example says", led, "20.4 mA"),
					same("Wire currents: the same on both boards", currents(c), currents(d))
				];
			}
		},
		{
			id: "names_power",
			group: "Names",
			title: "A power symbol that no source drives is reported",
			about: "A power symbol only names its net. When no voltage or current source reaches the net, through any parts but not through ground, a warning names the net and marks its power symbols: also when the only source reaches it through ground. A source on the net, one reaching it through a resistor or an open switch, a current source, or a behavioral source of either kind, drives it; a power symbol on ground needs none.",
			run: () => {
				const warning = (items) => {
					const found = checked(board(items)).warnings.filter((item) => item.message.startsWith("No source drives"));
					return found.length ? found.map((item) => item.message.split(':')[0] + " [" + item.elements.join(' ') + ']').join("; ") : "none";
				};
				// VCC on R1's top, R1 to ground; nothing drives it.
				const load = [
					{ id: "PWR1", type: "power", x: 4, y: 0, name: "VCC" },
					{ id: "R1", type: "resistor", x: 4, y: 0, rotation: 1 },
					{ id: "GND1", type: "ground", x: 4, y: 4 }
				];
				const source = (x, extra = []) => [{ id: "V1", type: "dc_voltage", x: x, y: 0, rotation: 1 }, { id: "GND2", type: "ground", x: x, y: 4 }].concat(extra);
				const behavioral = (output) => warning(load.concat([{ id: "B1", type: "behavioral", x: 10, y: 0, rotation: 1, values: { output: output, expression: "0.005" } }, { id: "GND2", type: "ground", x: 10, y: 4 }, { id: "PWR2", type: "power", x: 10, y: 0, name: "VCC" }]));
				const undriven = warning(load);
				const message = checked(board(load)).warnings.map((item) => item.message).join(' ');
				return [
					same("Nothing drives VCC", undriven, "No source drives VCC [PWR1]"),
					check("The message says why, and what to add", message.includes("only names a net") && message.includes("from VCC to ground"), message, "says a power symbol only names a net, and to add a source from VCC to ground"),
					same("V1 on VCC, by a second symbol", warning(load.concat(source(10, [{ id: "PWR2", type: "power", x: 10, y: 0, name: "VCC" }]))), "none"),
					same("V1 through R2 to VCC", warning(load.concat(source(10, [{ id: "R2", type: "resistor", x: 6, y: 0 }, { id: "W1", points: [[4, 0], [6, 0]] }]))), "none"),
					same("V1 through an open switch", warning(load.concat(source(10, [{ id: "S1", type: "toggle", x: 6, y: 0 }, { id: "W1", points: [[4, 0], [6, 0]] }]))), "none"),
					same("A current source on VCC", warning(load.concat([{ id: "I1", type: "dc_current", x: 10, y: 4, rotation: 3, values: { current: 1e-3 } }, { id: "GND2", type: "ground", x: 10, y: 4 }, { id: "PWR2", type: "power", x: 10, y: 0, name: "VCC" }])), "none"),
					same("A behavioral source of voltage on VCC", behavioral("voltage"), "none"),
					same("A behavioral source of current on VCC", behavioral("current"), "none"),
					same("V1 reaching VCC only through ground", warning(load.concat(source(10, [{ id: "R2", type: "resistor", x: 10, y: 0 }]))), "No source drives VCC [PWR1]"),
					same("Two symbols, one net: both marked", warning(load.concat([{ id: "R3", type: "resistor", x: 12, y: 0, rotation: 1 }, { id: "GND3", type: "ground", x: 12, y: 4 }, { id: "PWR3", type: "power", x: 12, y: 0, name: "VCC" }])), "No source drives VCC [PWR1 PWR3]"),
					same("A power symbol on ground", warning(source(10, [{ id: "R1", type: "resistor", x: 10, y: 0, rotation: 1 }, { id: "PWR1", type: "power", x: 10, y: 4, rotation: 2, name: "GND" }])), "none"),
					same("The example Net names and notes", warning(circuit.example("names").parts.map((part) => Object.assign({}, part)).concat(circuit.example("names").wires)), "none")
				];
			}
		},
		{
			id: "names_checks",
			group: "Names",
			title: "Checks of names, and names in messages",
			about: "A marker that touches nothing is lone, and marked open, but for a port with the name of a net or of a bit of its bus; a part whose end reaches only a net label is left out, as open; labels of one name join two ends. Names that differ only in case or spaces, and ground's names on a net that is not ground, are warned about. A net's names show in compile's maps and at the end of Topology's messages.",
			run: () => {
				const compile = (items) => circuit.compile(board(items));
				const lone = compile([
					{ id: "LBL1", type: "net_label", x: 0, y: 0, name: 'A' },
					{ id: "GND1", type: "ground", x: 10, y: 0 },
					{ id: "PWR1", type: "power", x: 20, y: 0, name: "VCC" },
					{ id: "LBL2", type: "net_label", x: 30, y: 0, name: 'B' },
					{ id: "W1", points: [[30, 0], [32, 0]] }
				]);
				const open = circuit.junctions(board([{ id: "LBL1", type: "net_label", x: 0, y: 0, name: 'A' }]), compile([{ id: "LBL1", type: "net_label", x: 0, y: 0, name: 'A' }])).open.map((point) => point.join(',')).join(' ');
				// R1 from a label to ground; R2 likewise; then both labels named the same.
				const pair = (first, second) => compile([
					{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1 }, { id: "GND1", type: "ground", x: 0, y: 4 },
					{ id: "R1", type: "resistor", x: 0, y: 0 }, { id: "LBL1", type: "net_label", x: 4, y: 0, name: first },
					{ id: "LBL2", type: "net_label", x: 10, y: 0, rotation: 2, name: second }, { id: "R2", type: "resistor", x: 10, y: 0, rotation: 1 }, { id: "GND2", type: "ground", x: 10, y: 4 }
				]);
				const apart = pair('A', 'B');
				const joined = pair('A', 'A');
				const warnings = (compiled) => compiled.name_warnings.map((item) => item.message.split(':')[0] + " [" + item.elements.join(' ') + ']').join("; ") || "none";
				const cased = pair("VCC", "Vcc");
				const spaced = pair("+5V", "+5 V");
				const grounded = compile([
					{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1 }, { id: "GND1", type: "ground", x: 0, y: 4 },
					{ id: "R1", type: "resistor", x: 0, y: 0 }, { id: "R2", type: "resistor", x: 4, y: 0, rotation: 1 }, { id: "LBL1", type: "net_label", x: 4, y: 4, name: "GND" }
				]);
				const truly = compile([
					{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1 }, { id: "GND1", type: "ground", x: 0, y: 4 }, { id: "LBL1", type: "net_label", x: 0, y: 4, rotation: 2, name: "GND" },
					{ id: "R1", type: "resistor", x: 0, y: 0, rotation: 0 }, { id: "R2", type: "resistor", x: 4, y: 0, rotation: 1 }, { id: "LBL2", type: "net_label", x: 4, y: 4, name: "GND" }
				]);
				// Two names on one net, and a net named only by its labels in an error: C1 alone between MID and ground.
				const two = compile([
					{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1 }, { id: "GND1", type: "ground", x: 0, y: 4 },
					{ id: "PWR1", type: "power", x: 0, y: 0, name: "+5V" }, { id: "LBL1", type: "net_label", x: 0, y: 0, rotation: 2, name: "VIN" }, { id: "R1", type: "resistor", x: 0, y: 0, rotation: 0 }, { id: "GND2", type: "ground", x: 4, y: 0 }
				]);
				const node_texts = circuit.node_texts(two);
				// The sheet of a block: port A beside a net of that name, D[1..0] beside a net named D0, and Y beside none.
				const ports = compile([
					{ id: "PORT1", type: "port", x: 40, y: 0, name: 'A' }, { id: "PORT2", type: "port", x: 40, y: 4, name: "D[1..0]" }, { id: "PORT3", type: "port", x: 40, y: 8, name: 'Y' }, { id: "LBL3", type: "net_label", x: 50, y: 8, name: 'Y' },
					{ id: "R1", type: "resistor", x: 0, y: 0 }, { id: "LBL1", type: "net_label", x: 0, y: 0, rotation: 2, name: 'A' }, { id: "LBL2", type: "net_label", x: 4, y: 0, name: "D0" }
				]);
				const floating = board([
					{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1 }, { id: "GND1", type: "ground", x: 0, y: 4 },
					{ id: "C1", type: "capacitor", x: 0, y: 0 }, { id: "LBL1", type: "net_label", x: 4, y: 0, name: "MID" },
					{ id: "LBL2", type: "net_label", x: 10, y: 0, rotation: 2, name: "MID" }, { id: "C2", type: "capacitor", x: 10, y: 0, rotation: 1 }, { id: "GND2", type: "ground", x: 10, y: 4 }
				]);
				const error = checked(floating).errors.map((item) => item.message).join(' ');
				return [
					same("Lone markers: touching nothing", lone.lone.join(' '), "LBL1 GND1 PWR1"),
					same("A lone label's open mark", open, "0,0"),
					same("A port that a net has the name of, and one that none has", ports.lone.join(' '), "PORT3 LBL3"),
					same("R1 and R2 ending on labels A and B: both left out", apart.open_parts.join(' '), "R1 R2"),
					same("Labels both named A: R1 and R2 on one node", joined.open_parts.join(' ') || "none", "none"),
					check("Labels both named A: the same node", joined.node_of.get(circuit.key(4, 0)) > 0 && joined.node_of.get(circuit.key(4, 0)) === joined.node_of.get(circuit.key(10, 0)), joined.node_of.get(circuit.key(4, 0)) + " and " + joined.node_of.get(circuit.key(10, 0)), "the same node"),
					same("VCC and Vcc", warnings(cased), "The names “VCC” and “Vcc” differ only in case or spaces, so they are two nets [LBL1 LBL2]"),
					same("+5V and +5 V", warnings(spaced), "The names “+5V” and “+5 V” differ only in case or spaces, so they are two nets [LBL1 LBL2]"),
					same("A label named GND on a net that is not ground", warnings(grounded), "“GND” is a name for ground, but its net is not ground [LBL1]"),
					same("Labels named GND on ground itself", warnings(truly), "none"),
					same("Two names on one net", node_texts.get(two.node_of.get(circuit.key(0, 0))), "+5V / VIN"),
					check("Names in Topology's error", error.includes("No DC path to ground") && error.endsWith("Nets: MID."), error, "ends with “Nets: MID.”")
				];
			}
		},
		{
			id: "names_flows",
			group: "Names",
			title: "Wire currents through names and ground symbols",
			about: "Current that leaves a wire through a ground symbol or a name is counted where it leaves. A ground symbol in the middle of a wire takes the current of the half that leads to it, and the other half carries none (before step 2.4 neither half showed current). Two ground symbols on one wire split its current in a way the ideal circuit does not determine. Through net labels, every wire carries its part's current.",
			run: () => {
				// V1 through R1 and R2 to a ground wire, W2, whose ground symbol is in its middle; V1's own ground is apart.
				const bus = (extra = []) => board([
					{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1, values: { voltage: 1 } }, { id: "GND1", type: "ground", x: 0, y: 4 },
					{ id: "R1", type: "resistor", x: 0, y: 0, values: { resistance: 1000 } }, { id: "W1", points: [[4, 0], [8, 0]] },
					{ id: "R2", type: "resistor", x: 8, y: 0, rotation: 1, values: { resistance: 1000 } },
					{ id: "GND2", type: "ground", x: 12, y: 4 }, { id: "W2", points: [[8, 4], [16, 4]] }
				].concat(extra));
				const flowing = (document, id) => {
					const compiled = circuit.compile(document);
					const read = readings(compiled);
					return read.ok ? wire_flows(document, compiled, circuit.flows(compiled, read.readings), id) : read.message;
				};
				// The divider's middle joined to C1 by MID, with R4 to ground from C1's side: through the labels flows R4's current.
				const named = board([
					{ id: "V1", type: "dc_voltage", x: 0, y: 0, rotation: 1, values: { voltage: 2 } }, { id: "GND1", type: "ground", x: 0, y: 4 },
					{ id: "R1", type: "resistor", x: 0, y: 0, values: { resistance: 1000 } }, { id: "W1", points: [[4, 0], [6, 0]] }, { id: "LBL1", type: "net_label", x: 6, y: 0, name: "MID" },
					{ id: "LBL2", type: "net_label", x: 12, y: 0, rotation: 2, name: "MID" }, { id: "W2", points: [[12, 0], [14, 0]] }, { id: "R4", type: "resistor", x: 14, y: 0, rotation: 1, values: { resistance: 1000 } }, { id: "GND2", type: "ground", x: 14, y: 4 }
				]);
				return [
					same("A ground symbol mid-wire: the half leading to it, then the other half", flowing(bus(), "W2"), "0.5000 mA, 0 mA"),
					same("Two ground symbols on the wire: the split between them", flowing(bus([{ id: "GND3", type: "ground", x: 16, y: 4 }]), "W2"), "0.5000 mA, 0 mA (not determined)"),
					same("Into the label MID: 1 mA", flowing(named, "W1"), "1.000 mA"),
					same("Out of the other MID label, into R4: 1 mA", flowing(named, "W2"), "1.000 mA")
				];
			}
		},
		{
			id: "names_files",
			group: "Names",
			title: "Names and notes in files",
			about: "A file keeps every name and note exactly. What is wrong with them is repaired, each kind with a note: a label with no name is named after itself, a name longer than 32 characters is cut, spaces in a name are tidied, a note with no text is left out, one longer than 2,000 characters is cut, and a note's blank ends and Windows line breaks are tidied. A version 2 file opens with an empty list of notes and nothing repaired.",
			run: () => {
				const kept = labeled();
				const text = JSON.stringify(kept);
				const again = circuit.read(JSON.parse(text));
				const long_name = 'N'.repeat(40);
				const long_note = 'x'.repeat(2100);
				const repaired = circuit.read({
					format: "circuit_simulator", version: 3,
					parts: [
						{ id: "LBL1", type: "net_label", x: 0, y: 0, rotation: 0, values: {} },
						{ id: "LBL2", type: "net_label", x: 5, y: 0, rotation: 0, values: {}, name: long_name },
						{ id: "PWR1", type: "power", x: 10, y: 0, rotation: 0, values: {}, name: "  V  CC " },
						{ id: "PWR2", type: "power", x: 15, y: 0, rotation: 0, values: {}, name: 5 }
					],
					notes: [
						{ id: "N1", x: 0, y: 5, text: '' },
						{ id: "N2", x: 0, y: 7, text: long_note },
						{ id: "N3", x: 0, y: 9, text: "\r\nOne\r\nTwo  \r\n" },
						{ id: "N4", x: 0, y: 11, text: 7 }
					]
				});
				const names = repaired.document.parts.map((part) => part.id + '=' + part.name).join(' ');
				const notes = repaired.document.notes.map((note) => note.id + '=' + JSON.stringify(note.text.length > 20 ? note.text.length + " characters" : note.text)).join(' ');
				const led = circuit.example("led");
				led.version = 2;
				delete led.notes;
				const old = circuit.read(JSON.parse(JSON.stringify(led)));
				return [
					same("The example: read back, unchanged", JSON.stringify(again.document), text),
					same("The example: nothing repaired", again.notes.join(' ') || "nothing", "nothing"),
					same("Repaired names", names, "LBL1=LBL1 LBL2=" + 'N'.repeat(32) + " PWR1=V CC PWR2=PWR2"),
					same("Repaired notes", notes, "N2=\"2000 characters\" N3=\"One\\nTwo\""),
					same("Repair notes", repaired.notes.length + " notes", "6 notes"),
					check("Each repair is named", ["named after itself: LBL1, PWR2", "were cut: LBL2", "became single spaces: PWR1", "2 notes had no text and were left out", "were cut: N2", "were tidied: N3"].every((part) => repaired.notes.join(' ').includes(part)), repaired.notes.join(' '), "every kind of repair, with its parts"),
					same("A version 2 file: notes", JSON.stringify(old.document.notes), "[]"),
					same("A version 2 file: nothing repaired", old.notes.join(' ') || "nothing", "nothing")
				];
			}
		},
		{
			id: "names_quick_add",
			group: "Names",
			title: "The picker's search reads names",
			about: "A word that is exactly one of a net label's or power symbol's terms, with other words, makes those words the name: a power symbol's in capitals. A supply's name alone lists a power symbol. Without a name, a label takes the next free NET name on the board and a power symbol VCC. A name too long is refused with the reason, and a value nobody can read is still noted when no name takes it.",
			run: () => {
				const board_parts = [Object.assign(parts.create("net_label", 0, 0, []), { name: "NET1" })];
				const first = (query) => {
					const found = library.search(query, board_parts);
					const result = found.results.find((item) => item.kind === "part");
					return result ? parts.types[result.type].label + (result.name ? ' ' + result.name : '') + (result.problem ? ": " + result.problem : '') : "nothing" + (found.notes.length ? ", a note" : '');
				};
				return [
					same("label clk", first("label clk"), "Net label clk"),
					same("net MID", first("net MID"), "Net label MID"),
					same("power vdd", first("power vdd"), "Power symbol VDD"),
					same("pwr +3v3", first("pwr +3v3"), "Power symbol +3V3"),
					same("vcc", first("vcc"), "Power symbol VCC"),
					same("-12v", first("-12v"), "Power symbol -12V"),
					same("label, with NET1 on the board", first("label"), "Net label NET2"),
					same("power", first("power"), "Power symbol VCC"),
					same("A name too long", first("label " + 'a'.repeat(33)), "Net label " + 'a'.repeat(33) + ": A name has at most 32 characters."),
					same("r 4,7k: still a note", first("r 4,7k"), "nothing, a note")
				];
			}
		},
		{
			id: "names_editing",
			group: "Names",
			title: "Copy, paste, move and turn with names and notes",
			about: "A copy takes notes with the rest, and a paste gives them fresh N names; pasted net labels keep their names, and the paste lists the names it joins on the board. A move carries notes; a turn keeps a note's text level, and four quarter turns or two flips bring it back exactly. A replaced power symbol keeps its name.",
			run: () => {
				const document = labeled();
				const selection = new Set(["R2", "R3", "LBL1", "W5", "N1"]);
				const copy = clipboard.take(document, selection);
				const joins = clipboard.named_joins(document, copy).join(' ');
				const pasted = clipboard.place(document, copy, [0, 30]);
				const label = document.parts.find((part) => pasted.ids.includes(part.id) && part.type === "net_label");
				const note = document.notes.find((item) => pasted.ids.includes(item.id));
				const text = clipboard.read(clipboard.text(clipboard.take(labeled(), new Set(["N2"]))));
				// Move R1 with a note; then turn them four times, and flip them twice.
				const moving = labeled();
				const plan = wiring.plan_move(moving, new Set(["R1", "N1"]));
				wiring.apply_move(moving, plan, [2, 1]);
				const moved = moving.notes.find((item) => item.id === "N1");
				const turning = labeled();
				const before = JSON.stringify(turning);
				const pick = new Set(["LBL2", "W6", "C1", "GND4", "N2"]);
				for (let index = 0; index < 4; index++) wiring.turn(turning, pick, "rotate");
				const rotated = JSON.stringify(turning) === before;
				wiring.turn(turning, pick, "left_right");
				const flipped_once = turning.notes.find((item) => item.id === "N2");
				const once = flipped_once.x + ',' + flipped_once.y;
				wiring.turn(turning, pick, "left_right");
				const flipped = JSON.stringify(turning) === before;
				return [
					same("Copied: parts, wire and note", clipboard.ids(copy).join(' '), "R2 R3 LBL1 W5 N1"),
					same("The names a paste joins", joins, "MID"),
					same("Pasted label: its name", label.name, "MID"),
					check("Pasted note: a fresh name, moved with the rest", note.id === "N3" && note.x === 3 && note.y === 47, note.id + " at " + note.x + ',' + note.y, "N3 at 3,47"),
					check("A note alone: through the clipboard's text", text !== null && text.fragment.notes.length === 1 && text.fragment.notes[0].text === circuit.example("names").notes[1].text, text ? text.fragment.notes.length + " note" : "nothing", "1 note, its text kept"),
					same("Moved with R1", moved.x + ',' + moved.y, "5,18"),
					check("Four quarter turns: back exactly", rotated, rotated ? "back" : "moved", "back"),
					check("A flip moves the note across, level", once !== "3,20", once, "elsewhere than 3,20"),
					check("Two flips: back exactly", flipped, flipped ? "back" : "moved", "back"),
					same("A power symbol replaced by a net label: its name", library.replacement(labeled().parts.find((part) => part.id === "PWR2"), "net_label", labeled().parts).name, "+5V")
				];
			}
		}
	];
}

module.exports = { tests: tests };
