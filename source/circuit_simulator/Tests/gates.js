/*
	circuit_simulator: tests of the gates made of transistors and of their measurements (roadmap step 6.2), run by run.js in
	Node, on the blocks as the picker places them. Validation.js holds the same circuits, as netlists, against ngspice.

	- Each gate of the library, as it is drawn, measures as ngspice's netlist of it does, from each of its inputs, and has the
	  truth table of its name; the transmission gate passes a voltage both ways, or neither. Those of a chip (roadmap step 9.9)
	  too, whose models ngspice has from SkyWater's own files, and what they leak.
	- What each pin is for, which blocks cannot be measured and why, a gate inside a block, a supply inside it, and an
	  instance with values of its own.
	- What the page shows of a measurement: its list, its plot's data, its CSV.
	- The 74LS chips, whose outputs jump where an input crosses a threshold, within their datasheets' times and levels.
	- The example's numbers.
*/

const path = require("node:path");
const { tools } = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const { check, same, near, says, simulate, volts_at, drawn, define, example } = tools(lookup);
	const { gate_ports, nmos, pmos } = tools;
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const gates = lookup("Gates");
	const gate_test = lookup("GateTest");
	const parts = lookup("Parts");
	const reference = lookup("Reference");

	// A measurement of a block's type, with what differs from its first setup.
	const measure = (project, instance, changes = {}) => {
		const block = blocks.is(instance) ? blocks.of(project, instance) : blocks.library(instance.type);
		const setup = Object.assign(gates.setup(project.blocks, block), changes);
		const { plan, problem } = gates.plan(project, instance, setup);
		return problem ? { problem: problem } : { setup: setup, plan: plan, result: gate_test.measure(plan) };
	};
	// The voltage of a pin of a circuit's first gate, after a millisecond.
	const settled = (document, name) => {
		const [gate] = document.parts;
		const [x, y] = parts.terminals(gate)[parts.pin_names(gate).indexOf(name)];
		return volts_at(simulate(document, [], [{ run: 1e-3 }], 1e-4), x, y);
	};

	return [
		{
			id: "gates_ngspice",
			group: "Logic gates",
			title: "The gates of the library, as drawn, measure as ngspice's netlists of them",
			about: "Each block that the picker places, on the bench the page draws around it, from each input: thresholds, levels and switching point within 2 µV, delays and transition times within 0.05 %, energies and the input capacitance within 0.1 % of C V² and of C at 5 V and 50 pF, those of a chip at 1.8 V and 10 fF. What a chip's gates leak, within 1 fW.",
			source: "Reference/gate_*.cir and chip_*.cir, ngspice; a drawing that is wired otherwise, or another way of its pins, would not agree",
			run: () => blocks.aside(() => {
				const checks = [];
				for (const [type, input, key] of [["cmos_inverter", 'A', "gate_cmos_inverter"], ["cmos_nand", 'A', "gate_cmos_nand_a"], ["cmos_nand", 'B', "gate_cmos_nand_b"], ["cmos_nor", 'A', "gate_cmos_nor_a"], ["cmos_nor", 'B', "gate_cmos_nor_b"], ["cmos_transmission", 'A', "gate_cmos_transmission"], ["rtl_nor", 'A', "gate_rtl_nor"], ["dtl_nand", 'A', "gate_dtl_nand"], ["chip_inverter", 'A', "chip_inverter"], ["chip_nand", 'A', "chip_nand_a"], ["chip_nand", 'B', "chip_nand_b"], ["chip_nor", 'A', "chip_nor_a"], ["chip_nor", 'B', "chip_nor_b"]]) {
					const name = blocks.library("library:" + type).name + " from " + input;
					const { problem, result, setup } = measure(circuit.empty(), { type: "library:" + type }, { input: input });
					if (problem || result.failure) {
						checks.push(check(name, false, problem || result.failure, "measured"));
						continue;
					}
					const { levels } = result;
					const { values } = reference.data[key];
					const falls = values.out1 < values.out0;
					let volts = 0;
					const pairs = [["v_min", Math.min(values.out0, values.out1)], ["v_max", Math.max(values.out0, values.out1)]];
					for (const level of ["v_il", "v_ih", "v_ol", "v_oh", "v_m"])
						if (level in values) pairs.push([level, values[level]]);
						else checks.push(same(name + ": " + level, levels[level], null));
					for (const [level, expected] of pairs) volts = Math.max(volts, Math.abs(levels[level] - expected));
					let times = 0;
					let energies = 0;
					for (const [edge, falling] of [["up", falls], ["down", !falls]]) {
						times = Math.max(times, Math.abs((falling ? levels.t_phl : levels.t_plh) / values["delay_" + edge] - 1), Math.abs((falling ? levels.t_thl : levels.t_tlh) / values["transition_" + edge] - 1));
						// The transmission gate has no supply: ngspice's is its inputs'.
						if (levels.e_rise !== null) energies = Math.max(energies, Math.abs((falling ? levels.e_fall : levels.e_rise) - values["energy_" + edge]) / (setup.load * setup.supply * setup.supply));
					}
					checks.push({ label: name + ": voltages, the worst", value: volts, limit: 2e-6, unit: "volt", passed: volts <= 2e-6 });
					checks.push({ label: name + ": times, the worst", value: times, limit: 5e-4, unit: "fraction", passed: times <= 5e-4 });
					checks.push({ label: name + ": energies, the worst", value: energies, limit: 1e-3, unit: "fraction", passed: energies <= 1e-3 });
					const capacitance = Math.abs(levels.c_in - (values.capacitance_up + values.capacitance_down) / 2) / setup.load;
					checks.push({ label: name + ": input capacitance", value: capacitance, limit: 1e-3, unit: "fraction", passed: capacitance <= 1e-3 });
					if (type.startsWith("chip_")) checks.push(near(name + ": power at rest, output low", levels.p_low, setup.supply * (falls ? values.sup1 : values.sup0), 1e-15, "watt"), near(name + ": power at rest, output high", levels.p_high, setup.supply * (falls ? values.sup0 : values.sup1), 1e-15, "watt"));
				}
				return checks;
			})
		},
		{
			id: "gates_truth",
			group: "Logic gates",
			title: "Every gate has the truth table of its name, and the transmission gate passes both ways or neither",
			about: "Each combination of the inputs at 0 V and at the supply, from the operating point on for 1 ms: an output that should be 1 is above 90 % of the supply and one that should be 0 below 10 %. The transmission gate, its far side with 10 kΩ to ground: within 1 % of the near side when it is on, below 1 mV when it is off, from either side.",
			source: "The gates' names",
			run: () => blocks.aside(() => {
				const checks = [];
				const nand = (a, b) => !(a && b);
				const nor = (a, b) => !(a || b);
				for (const [type, supply, count, rule] of [["cmos_inverter", 5, 1, (a) => !a], ["cmos_nand", 5, 2, nand], ["cmos_nor", 5, 2, nor], ["rtl_nor", 3.6, 2, nor], ["dtl_nand", 5, 2, nand], ["chip_inverter", 1.8, 1, (a) => !a], ["chip_nand", 1.8, 2, nand], ["chip_nor", 1.8, 2, nor]]) {
					let worst_low = 0;
					let worst_high = supply;
					let wrong = '';
					for (let row = 0; row < 1 << count; row++) {
						const levels = [Boolean(row & 1), Boolean(row & 2)];
						const document = drawn("library:" + type, supply, [{ nets: { A: 'a', B: 'b', Y: 'y' } }], count > 1 ? { a: levels[0] ? supply : 0, b: levels[1] ? supply : 0 } : { a: levels[0] ? supply : 0 });
						const volts = settled(document, 'Y');
						if (rule(...levels)) worst_high = Math.min(worst_high, volts);
						else worst_low = Math.max(worst_low, volts);
						if (rule(...levels) ? volts < 0.9 * supply : volts > 0.1 * supply) wrong += ' ' + levels.join() + " gives " + volts;
					}
					checks.push(same(blocks.library("library:" + type).name + ": wrong rows", wrong.trim() || "none", "none"));
					checks.push({ label: "Its highest 0", value: worst_low, limit: 0.1 * supply, unit: "volt", passed: worst_low < 0.1 * supply });
					checks.push({ label: "Its lowest 1", value: worst_high, limit: 0.9 * supply, unit: "volt", passed: worst_high > 0.9 * supply });
				}
				for (const [from, to] of [['A', 'B'], ['B', 'A']]) {
					let on = 0;
					let off = 0;
					for (const volts of [0, 1, 2.5, 4, 5]) {
						for (const enabled of [true, false]) {
							const far = settled(drawn("library:cmos_transmission", 5, [{ nets: { [from]: "near", [to]: "far", EN: "en", nEN: "nen" } }], { near: volts, en: enabled ? 5 : 0, nen: enabled ? 0 : 5 }, [["resistor", { resistance: 10e3 }, ["far", "ground"]]]), to);
							if (enabled) on = Math.max(on, Math.abs(far - volts));
							else off = Math.max(off, Math.abs(far));
						}
					}
					checks.push({ label: "Transmission gate, on, from " + from + ": what it loses", value: on, limit: 0.05, unit: "volt", passed: on < 0.05 });
					checks.push({ label: "Off, from " + from + ": what passes", value: off, limit: 1e-3, unit: "volt", passed: off < 1e-3 });
				}
				return checks;
			})
		},
		{
			id: "gates_placed",
			group: "Logic gates",
			title: "A gate placed again is the same block, also after saving and opening",
			about: "The library's NAND gate goes into a project once, however often it is placed, and has the fields that a file keeps and no others. After the project was written and read it is still that one. Once the project's was changed, the library's comes in beside it. Tables that a file's block has not got come along with the next one placed.",
			source: "Blocks.import",
			run: () => blocks.aside(() => {
				const checks = [];
				const copy = (value) => JSON.parse(JSON.stringify(value));
				const project = circuit.empty();
				const type = blocks.import(project, "library:cmos_nand");
				checks.push(same("Placed twice", blocks.import(project, "library:cmos_nand") + ", " + project.blocks.length, type + ", 1"));
				checks.push(same("Its fields", Object.keys(project.blocks[0]).sort().join(), "about,id,name,notes,parts,source,timing,vectors,wires"));
				const opened = circuit.read(copy(project));
				checks.push(same("Notes when it is read again", opened.notes.join(' ') || "none", "none"));
				checks.push(same("Read again it is the same", JSON.stringify(opened.document.blocks), JSON.stringify(project.blocks)));
				checks.push(same("Placed again after that", blocks.import(opened.document, "library:cmos_nand") + ", " + opened.document.blocks.length, type + ", 1"));
				delete opened.document.blocks[0].timing;
				blocks.import(opened.document, "library:cmos_nand");
				checks.push(same("Its tables come along", JSON.stringify(opened.document.blocks[0].timing) === JSON.stringify(project.blocks[0].timing) && opened.document.blocks.length === 1, true));
				opened.document.blocks[0].parts.pop();
				const beside = blocks.import(opened.document, "library:cmos_nand");
				checks.push(same("Beside one that was changed", (beside !== type) + ", " + opened.document.blocks.length, "true, 2"));
				return checks;
			})
		},
		{
			id: "gates_plans",
			group: "Logic gates",
			title: "What each pin is for, what cannot be measured, and gates inside blocks",
			about: "The roles of the pins, from their directions. A block without an input or an output, with 11 inputs, with two supplies, or with nothing on the pin asked for says so. A supply inside the block, in place of a pin, gives the same numbers, bit for bit. A NAND gate and an inverter inside one block are an AND gate: it does not invert, and it is later than the NAND alone. An instance whose collector resistor is 1.28 kΩ in place of 640 Ω takes half the power at rest.",
			source: "Gates.js",
			run: () => blocks.aside(() => {
				const checks = [];
				const roles = (type) => JSON.stringify(gates.roles([], blocks.library("library:" + type)));
				checks.push(same("The NAND gate's pins", roles("cmos_nand"), `{"inputs":["A","B"],"outputs":["Y"],"supplies":["VDD"],"grounds":["GND"],"powers":[]}`));
				checks.push(same("The transmission gate's", roles("cmos_transmission"), `{"inputs":["A","EN","nEN"],"outputs":["B"],"supplies":[],"grounds":[],"powers":[]}`));

				const project = circuit.empty();
				const resistor = (from, to) => ["resistor", [from, to], { resistance: 1000 }];
				const refused = (what, id, ports, own_parts, words, changes = {}) => {
					const type = define(project, id, what, ports, own_parts);
					const { problem } = measure(project, { type: type }, changes);
					checks.push(says(what, problem || "measured", words));
				};
				refused("No input", "B1", [['Y', "output"], ["GND", "ground"]], [resistor('Y', "GND")], "It has no input");
				refused("No output", "B2", [['A', "input"], ["GND", "ground"]], [resistor('A', "GND")], "It has no output");
				const eleven = [];
				const loads = [];
				for (let index = 0; index < 11; index++) {
					eleven.push(['I' + index, "input"]);
					loads.push(resistor('I' + index, 'Y'));
				}
				refused("Eleven inputs", "B3", eleven.concat([['Y', "output"]]), loads, "11 inputs, and 10 is the most");
				refused("Two supplies", "B4", gate_ports.concat([["VEE", "power"]]), [pmos('A', 'Y', "VDD"), nmos('A', 'Y', "VEE"), resistor('B', "GND")], "more than one supply");
				refused("Nothing on its output", "B5", gate_ports, [resistor('A', 'B')], "Nothing in it is on its output, Y");
				refused("Nothing on its input", "B6", gate_ports, [pmos('A', 'Y', "VDD"), nmos('A', 'Y', "GND")], "Nothing in it is on its input, B", { input: 'B' });

				const inverter = [pmos('A', 'Y', "VDD"), nmos('A', 'Y', "GND")];
				const pins = define(project, "B7", "Inverter", [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]], inverter);
				const inside = define(project, "B8", "Supply inside", [['A', "input"], ['Y', "output"]], inverter);
				const sheet = blocks.find(project, "B8");
				// The labels that define put on the transistors are on the power symbol's net, by its name.
				sheet.parts.push(Object.assign(parts.create("power", 200, 0, sheet.parts), { name: "VDD" }), parts.create("ground", 220, 0, sheet.parts), Object.assign(parts.create("net_label", 220, 0, sheet.parts), { name: "GND" }));
				blocks.bind(project.blocks);
				checks.push(same("A supply inside is one of its roles", gates.roles(project.blocks, sheet).powers.join(), "VDD"));
				const [with_pins, with_inside] = [measure(project, { type: pins }), measure(project, { type: inside })];
				checks.push(same("It measures as the one with pins", JSON.stringify(with_inside.result && with_inside.result.levels), JSON.stringify(with_pins.result && with_pins.result.levels)));

				const nand = blocks.import(project, "library:cmos_nand");
				blocks.bind(project.blocks);
				const and = define(project, "B9", "AND", gate_ports, [[nand, ['A', 'B', "VDD", "GND", "N1"]], [pins, ["N1", 'Y', "VDD", "GND"]]]);
				const and_pins = [];
				for (const { name } of blocks.pins(blocks.find(project, blocks.id_of(pins)))) and_pins.push(name);
				checks.push(same("The inner inverter's pins, in their order", and_pins.join(), "A,Y,VDD,GND"));
				const [alone, both] = [measure(project, { type: nand }), measure(project, { type: and })];
				checks.push(same("NAND and inverter: inverting", both.result.failure || both.result.inverting, false));
				checks.push(same("The other input is high", gates.held(both.plan, both.result), "B high"));
				checks.push(check("Its delay to a falling output, over the NAND's to a rising one", both.result.levels.t_phl > alone.result.levels.t_plh, both.result.levels.t_phl, alone.result.levels.t_plh));

				// P_L: the supply's voltage times the collector resistor's current, but for what the transistors that are off leak.
				for (const [label, overrides, resistance] of [["As it is", null, 640], ["With 1.28 kΩ of its own", 1280, 1280]]) {
					const instance = { type: "library:rtl_nor" };
					if (overrides) {
						for (const part of blocks.library("library:rtl_nor").parts)
							if (part.type === "resistor" && part.values.resistance === 640) instance.overrides = { [part.id + ".resistance"]: overrides };
					}
					const { result } = measure(circuit.empty(), instance);
					checks.push(near("RTL NOR, " + label + ": power at rest, output low", result.levels.p_low, 3.6 * (3.6 - result.levels.v_min) / resistance, 1e-9, "watt"));
				}
				// One that something is changed in is a block of another id (Blocks.own), and is made for the same supply.
				const changed = circuit.empty();
				const nor = blocks.import(changed, "library:rtl_nor");
				blocks.bind(changed.blocks);
				changed.parts.push(parts.create(nor, 0, 0, []));
				blocks.own(changed, "X1");
				checks.push(same("RTL NOR, one that is an instance's own: another id, and its supply", (changed.parts[0].type !== nor) + ", " + gates.setup(changed.blocks, blocks.at(changed, "X1")).supply, "true, 3.6"));
				return checks;
			})
		},
		{
			id: "gates_chips",
			group: "Logic gates",
			title: "The 74LS chips of the library measure as their datasheets have them",
			about: "The transfer curve is a sweep, and a 74LS output that is a 1 with nothing on it stands where its curve ends without current, which stopped it once. Every chip whose output follows an input: its thresholds are the family's 0.8 V and 2 V, its output is under 0.5 V and over 2.7 V, and at 50 pF each delay lies between the datasheet's typical time at 15 pF, less 1 ns as the edge at the input reaches a threshold before its middle, and its maximum.",
			source: "The datasheets that Chips.js names: each chip's times, and the family's levels",
			run: () => blocks.aside(() => {
				const checks = [];
				for (const [chip, input, output, to_high, to_low] of [["74ls00", "1A", "1Y", [9, 15], [10, 15]], ["74ls02", "1A", "1Y", [10, 15], [10, 15]], ["74ls04", "1A", "1Y", [9, 15], [10, 15]], ["74ls08", "1A", "1Y", [8, 15], [10, 20]], ["74ls32", "1A", "1Y", [14, 22], [14, 22]], ["74ls86", "1A", "1Y", [12, 23], [10, 17]], ["74ls138", 'A', "Y0", [11, 20], [18, 41]], ["74ls139", "1nG", "1Y0", [16, 24], [21, 32]], ["74ls157", "1A", "1Y", [9, 14], [9, 14]], ["74ls283", "A1", "S1", [15, 24], [15, 24]], ["74ls245", "A1", "B1", [8, 12], [8, 12]]]) {
					const { name } = blocks.library("library:" + chip);
					const { problem, result } = measure(circuit.empty(), { type: "library:" + chip }, { input: input, output: output });
					if (problem || result.failure) {
						checks.push(check(name, false, problem || result.failure, "measured"));
						continue;
					}
					const { levels } = result;
					const volts = Math.max(Math.abs(levels.v_il - 0.8), Math.abs(levels.v_ih - 2));
					checks.push({ label: name + ": its thresholds, 0.8 V and 2 V", value: volts, limit: 5e-6, unit: "volt", passed: volts <= 5e-6 });
					checks.push(check(name + ": low and high", levels.v_ol < 0.5 && levels.v_oh > 2.7, levels.v_ol.toFixed(2) + " V, " + levels.v_oh.toFixed(2) + " V", "under 0.5 V, over 2.7 V"));
					for (const [way, delay, [typical, most]] of [["high", levels.t_plh, to_high], ["low", levels.t_phl, to_low]])
						checks.push(check(name + ": its delay to " + way, delay >= (typical - 1) * 1e-9 && delay <= most * 1e-9, (delay * 1e9).toFixed(1) + " ns", typical - 1 + " to " + most + " ns"));
				}
				return checks;
			})
		},
		{
			id: "gates_shown",
			group: "Logic gates",
			title: "What the page shows of a measurement: its list, its plots and its CSV",
			about: "The list has a value and a definition for each measurement there is; a gate without gain says why it has no thresholds. The transfer curve goes from 0 V to the supply with its two points of slope −1 marked on it; an edge has the output, the input and the supply's current. The timing tables show a curve for each load. The CSV holds every number to its last digit.",
			source: "Gates.js and Plot.js's header",
			run: () => blocks.aside(() => {
				const checks = [];
				const { setup, plan, result } = measure(circuit.empty(), { type: "library:cmos_nand" });
				const block = blocks.library("library:cmos_nand");
				const { groups, note } = gates.rows(result);
				const listed = [];
				let bare = 0;
				for (const { rows } of groups)
					for (const row of rows) {
						listed.push(row.symbol);
						if (!row.text || !row.info || !row.label) bare++;
					}
				checks.push(same("The list's measurements", listed.join(' '), "V_IL V_IH V_OL V_OH NM_L NM_H V_M V_MIN V_MAX P_L P_H t_PHL t_PLH t_THL t_TLH E_HL E_LH C_IN"));
				checks.push(same("Without a value or a definition", bare, 0));
				checks.push(same("Its note", note, null));
				const passing = measure(circuit.empty(), { type: "library:cmos_transmission" });
				checks.push(says("A transmission gate's note", gates.rows(passing.result).note, "it has no gain"));

				const curve = gates.view(setup, result, "curve");
				const [{ x, ys }] = curve.curves;
				checks.push(same("The curve's ends", x[0] + " to " + x[x.length - 1], "0 to 5"));
				checks.push(same("Its traces and their points", curve.traces.length + " of " + x.length + ", " + ys[0].length + ", " + ys[1].length, "2 of " + x.length + ", " + x.length + ", " + x.length));
				checks.push(same("Its marks", curve.marks.length + ": " + (curve.marks[0].x === result.levels.v_il) + ", " + (curve.marks[1].x === result.levels.v_ih), "2: true, true"));
				for (const what of ["fall", "rise"]) {
					const { traces, curves } = gates.view(setup, result, what);
					const [output] = curves[0].ys;
					const names = [];
					for (const trace of traces) names.push(trace.id);
					checks.push(same("The edge that goes to " + (what === "fall" ? "low" : "high"), names.join() + ": " + (output[output.length - 1] > output[0] ? "up" : "down"), "output,input,supply: " + (what === "fall" ? "down" : "up")));
				}
				checks.push(same("An edge that was not measured", gates.view(setup, Object.assign({}, result, { edges: { rise: null, fall: null } }), "fall").note, "Not measured."));

				const { timing } = block;
				let arc = null;
				for (const one of timing.arcs) {
					if (one.input !== 0 || one.to !== '1') continue;
					arc = one;
					break;
				}
				const least_load = [];
				for (const row of arc.delays) least_load.push(row[0]);
				const table = gates.table_view(timing, setup, "table_rise");
				checks.push(same("The delay table's curves, one for each load", table.curves.length, arc.loads.length));
				checks.push(same("Its first curve is the first load's delays", JSON.stringify(table.curves[0].ys[0]), JSON.stringify(least_load)));
				checks.push(same("Its first load's name", table.curves[0].label, "0 F"));
				const bipolar = blocks.library("library:rtl_nor");
				checks.push(same("Over gates in place of farads", gates.table_view(bipolar.timing, gates.setup([], bipolar), "table_rise").curves[1].label, "1 gate"));
				checks.push(says("A pin that the tables have not", gates.table_view(timing, Object.assign({}, setup, { input: 'C' }), "table_rise").note, "no such edge from C to Y"));

				const lines = gates.csv(`NAND, "my" gate`, setup, plan, result, timing).split("\r\n");
				const value = (symbol) => {
					for (const line of lines)
						if (line.startsWith(symbol + ',')) return Number(line.split(',')[1]);
					return NaN;
				};
				checks.push(same("The CSV's first line", lines[0], `Gate,"NAND, ""my"" gate"`));
				checks.push(same("Its V_IL and t_PHL, every digit", value("V_IL") === result.levels.v_il && value("t_PHL") === result.levels.t_phl, true));
				const curve_at = lines.indexOf("Transfer curve");
				const last = [];
				for (const column of [result.curve.input, result.curve.output, result.curve.supply]) last.push(column[column.length - 1]);
				checks.push(same("Its curve's last point", lines[curve_at + 1 + result.curve.input.length], last.join()));
				const tables_at = lines.indexOf("Timing tables,5 V,27 °C");
				let rows = 0;
				for (const { slopes, loads } of timing.arcs) rows += slopes.length * loads.length;
				checks.push(same("Its timing tables' rows", lines.length - tables_at - 3, rows));
				checks.push(same("Without tables, none", gates.csv("NAND", setup, plan, result).includes("Timing tables"), false));
				return checks;
			})
		},
		{
			id: "gates_example",
			group: "Logic gates",
			title: "The half adder adds, and its words are true",
			about: "The example's two switches in each of their four positions, 2 ms on: the red LED, the sum, carries its current when exactly one is closed, and the green one, the carry, when both are. The currents and the first gate's thresholds and delays are the numbers that its description says.",
			source: "The example Half adder of NAND gates in Circuit.js",
			run: () => blocks.aside(() => {
				const checks = [];
				let words = '';
				let [sum, carry] = [0, 0];
				for (const [a, b] of [[false, false], [true, false], [false, true], [true, true]]) {
					const { document, words: text } = example("half_adder");
					words = text;
					for (const part of document.parts) {
						if (part.id === "S1") part.values.closed = a;
						if (part.id === "S2") part.values.closed = b;
					}
					const run = simulate(document, [], [{ run: 2e-3 }]);
					const lit = [];
					for (const id of ["D1", "D2"]) lit.push(run.reading(id).reading.current);
					const bits = [];
					for (const current of lit) bits.push(current > 1e-3 ? 1 : current < 1e-9 ? 0 : 'X');
					checks.push(same("A " + Number(a) + ", B " + Number(b) + ": sum and carry", bits.join(), Number(a !== b) + ',' + Number(a && b)));
					if (a && !b) [sum] = lit;
					if (a && b) [, carry] = lit;
				}
				checks.push(says("The sum's current", words, (sum * 1e3).toFixed(1) + " mA"));
				checks.push(says("The carry's", words, (carry * 1e3).toFixed(1) + " mA"));
				const { document } = example("half_adder");
				let gate = null;
				for (const part of document.parts) {
					if (part.id !== "X1") continue;
					gate = part;
					break;
				}
				const { levels } = measure(document, gate).result;
				checks.push(says("What Measure it gives for X1: V_IL", words, levels.v_il.toFixed(2) + " V"));
				checks.push(says("V_IH", words, levels.v_ih.toFixed(2) + " V"));
				checks.push(says("Its delays", words, (levels.t_phl * 1e9).toFixed(1) + " ns falling and " + (levels.t_plh * 1e9).toFixed(1) + " ns rising"));
				return checks;
			})
		}
	];
}

module.exports = { tests: tests };
