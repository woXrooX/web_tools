/*
	circuit_simulator: tests of the transistors inside a chip (roadmap step 9.9), run by run.js in Node: of what the tool has of SkyWater's kit SKY130 (Sky130.js), of its two parts (ChipParts.js), and of what a circuit does with them.

	What such a transistor carries, stores and leaks is compared with ngspice, which runs the kit's own files, in the validation tests (ChipTest.js, AnalysisTest.js), and so are the gates (gates.js) and a netlist that goes out (netlists.js). Here:
	- The kit's numbers come out of the tool's shorter form as SkyWater wrote them, every size has a model, and no current jumps where the models of two sizes meet.
	- The sizes at which the kit's own numbers jump: that ngspice has the same, that the part says so, and that no other size is called one.
	- The sizes that a part takes, and why it refuses the others; what a part with fingers and with others in parallel becomes, as xschem's symbols for this kit have it.
	- Its body: on nothing it is told of, and its current is one that a probe can read, at rest, at a frequency and in the noise.
	- The voltages past which SkyWater's models do not hold, in words, and that an overshoot of picoseconds is none.
	- Another size while a circuit runs, and a sweep of its sizes: from where to where it goes, and what it refuses.
	- A hundred of them with the engine's options rest and bypass, which leave out what is quiet (leaving_out.js has these options themselves).
	- Rings of up to 513 inverters at rest, where each amplifies the one before it, how such a ring starts, and how a latch leaves its balance, with rest too.
	- A cold chip whose supply is almost off, where femtoamperes hold a gate's output.
	- Circuits that are hard to solve at rest, two against ngspice and 400 that random parts make, and wide transistors that are on, with nothing else on their ends.
	- Moments from which BSIM4's equations have no way on, as there can be where a body is driven forward: the run goes over them and says so, or ends with the reason.
	- The process corner: in a file, in a script, inside blocks, and what it does.
	- The supply and the test circuit that a gate of such transistors is measured with.
	- SkyWater's own cells, xschem's netlists and Magic's, pasted in; and what is refused of them, with its reason.
	- By how much the thresholds of two transistors differ, as the kit has it, and the runs that draw it.
	- The three examples, against the words of their descriptions.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));
const work = require(path.join(__dirname, "work.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const gates = lookup("Gates");
	const topology = lookup("Topology");
	const units = lookup("Units");
	const engine_class = lookup("Engine");
	const analyses = lookup("Analyses");
	const curves = lookup("Curves");
	const subcircuits = lookup("Subcircuits");
	const spice = lookup("Spice");
	const chip_parts = lookup("ChipParts");
	const sky130 = lookup("Sky130");
	const tolerances = lookup("Tolerances");
	const tables = lookup("Sky130Tables");
	const lab_class = lookup("Lab");
	const notes_class = lookup("SolveNotes");
	const { check, same, near, says, joined, simulate, example, define } = draw.tools(lookup);
	const { abs, max, min, sqrt } = Math;

	const source = (voltage, net) => ["dc_voltage", { voltage: voltage }, [net, "ground"]];
	// One transistor with its gate, drain, source and body on sources of these voltages, which are V1 to V4: a circuit.
	const held = (type, values, volts) => {
		const list = [[type, values, ['g', 'd', 's', 'b']]];
		for (const [index, net] of ['g', 'd', 's', 'b'].entries()) list.push(source(volts[index], net));
		return joined(list);
	};
	// A circuit solved at rest: { compiled, engine }, or what stopped it, thrown.
	const solved = (document) => {
		blocks.bind(document.blocks);
		const compiled = circuit.compile(document);
		const { errors } = topology.check(compiled.netlist);
		if (errors.length) throw new Error(errors[0].message);
		const engine = new engine_class(structuredClone(compiled.netlist), document.settings.options);
		const found = engine.operating_point();
		if (!found.ok) throw new Error(found.message);
		return { compiled: compiled, engine: engine };
	};
	const element_of = ({ netlist }, id) => {
		for (const element of netlist.elements)
			if (element.id === id) return element;
		return null;
	};
	// Elements of the engine: a transistor 0.15 µm long, a source to ground, and SkyWater's smallest inverter from net 1 with 2 fF at its output.
	const transistor = (name, nodes, device, width) => Object.assign({ id: name, kind: "bsim4", nodes: nodes, device: device, corner: sky130.typical, w: width, l: 0.15e-6, nf: 1, m: 1, nrd: 0.14e-6 / width, nrs: 0.14e-6 / width, delvto: 0 }, chip_parts.diffusions(width, 1));
	const voltage = (name, node, waveform) => ({ id: name, kind: "source", type: "voltage", nodes: [node, 0], waveform: waveform });
	const inverter = (output, input) => [transistor('P' + output, [output, input, 1, 1], "pfet_01v8", 1e-6), transistor('N' + output, [output, input, 0, 0], "nfet_01v8", 0.65e-6), { id: 'C' + output, kind: "capacitor", nodes: [output, 0], capacitance: 2e-15 }];
	// What a probe reads at rest.
	const read = ({ compiled, engine }, probe) => {
		let sum = 0;
		const { terms } = circuit.probe_terms(compiled, probe);
		for (const { node, element, quantity, sign } of terms) sum += sign * (node !== undefined ? engine.voltage(node) : engine.measure(compiled.netlist.elements[element].id)[quantity]);
		return sum;
	};
	const warnings_of = (document) => {
		blocks.bind(document.blocks);
		const compiled = circuit.compile(document);
		const said = [];
		for (const { message } of circuit.problems(document, compiled, topology.check(compiled.netlist)).warnings) said.push(message);
		return said.join(' ');
	};
	const values_of = (type, changes) => {
		const values = {};
		for (const { key, initial } of parts.types[type].values) values[key] = initial;
		return Object.assign(values, changes);
	};
	const type_of = (device) => sky130.channel(device) === "NMOS" ? "nmos_sky130" : "pmos_sky130";
	// The drain's current of a transistor with its source and its body at 0 V, in the direction in which it conducts.
	const drain_current = (device, corner, width, length, gate, drain) => {
		const way = sky130.channel(device) === "NMOS" ? 1 : -1;
		const nodes = [1, 2, 0, 0];
		const netlist = {
			node_count: 3, temperature: 300.15,
			elements: [{ id: "M1", kind: "bsim4", nodes: nodes, device: device, corner: corner, w: width, l: length }, { id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: way * drain } }, { id: "V2", kind: "source", type: "voltage", nodes: [2, 0], waveform: { shape: "dc", value: way * gate } }]
		};
		const engine = new engine_class(netlist, { gmin: 1e-15 });
		const found = engine.operating_point();
		return found.ok ? way * engine.measure("M1").current : NaN;
	};

	return [
		{
			id: "chip_numbers",
			group: "Chip transistors",
			title: "The kit's numbers come out as SkyWater wrote them",
			about: "Sky130Tables.js has most parameters of a transistor as their values at the corners of its bins of sizes, and Sky130.card works out from those the four numbers of each bin that the kit has: P + LP / Leff + WP / Weff + PP / (Leff Weff). Here five parameters of three bins, read by eye from the kit's files, at the corners of each bin and in its middle, to 1e-9. What a corner of the process changes, by the numbers of the kit's files for it. And every bin of every transistor has a model: at each corner it conducts at its supply, more than while its gate is at 0 V.",
			source: "combined_models/continuous of SkyWater's kit, commit " + tables.commit.slice(0, 7) + ": models_fet/sky130_fd_pr__nfet_01v8.spice (nshort_model.32 and .48), sky130_fd_pr__pfet_01v8_hvt.spice (phighvt_model.32), parameters_fet_ff.spice and parameters_fet_sf.spice",
			run: () => {
				const checks = [];
				const written = [
					["nfet_01v8", [1e-6, 3e-6], [0.15e-6, 0.18e-6], 1.1932e-8, 2.1859e-8, {
						vth0: [0.759048887425729, -4.230100381211201e-8, -1.6256345045912e-7, 2.646483369508436e-14], u0: [0.041098529733864, -1.860894229335405e-9, -1.430479191079305e-8, 1.797431358823641e-15],
						vsat: [5.599549984204079e4, 0.012972577641245, 0.105678660575932, -1.065971446272146e-8], nfactor: [0.970603803870452, 3.128061320207972e-7, -6.126933424180614e-6, 7.026425502137226e-13], voff: [-0.16985218591, 0, -3.603061541361336e-8, 0]
					}],
					["nfet_01v8", [0.42e-6, 0.55e-6], [0.15e-6, 0.18e-6], 1.1932e-8, 2.1859e-8, {
						vth0: [0.624388294635715, -9.469892261755594e-9, -5.599904570804793e-9, -6.119141438378658e-15], u0: [0.0935552262646, -1.07537132179227e-8, -3.725142179865745e-8, 5.79637656634135e-15],
						k1: [-1.38213718315927, 2.887518774696176e-7, 8.613887705177163e-7, -1.086521339580226e-13], eta0: [2.595046688830924, -3.269878247525873e-7, -9.764693581666778e-7, 1.230396326735531e-13], pclm: [1.185150082225572, -1.217273367246878e-7, -3.186486268254107e-7, 3.657015186719505e-14]
					}],
					["pfet_01v8_hvt", [1e-6, 3e-6], [0.15e-6, 0.18e-6], -1.176e-8, 9.364e-9, {
						vth0: [-0.96050049426552, -2.511554607504769e-8, 1.637428629933272e-7, -2.841266158660214e-14], u0: [0.017596375592773, -2.690901967721987e-9, -1.238401688107484e-8, 2.136184055958732e-15],
						vsat: [2.108228866227198e5, -0.022831741926774, 0.399106607373502, -6.925297851144999e-8], eta0: [0.763884965679928, -4.752451924478106e-8, -8.165255794025297e-7, 1.41683518537927e-13], pclm: [0.372684797118254, 7.877365921044046e-8, -5.066448011136777e-7, 8.791300588924535e-14]
					}]
				];
				for (const [device, [narrow, wide], [short, long], lint, wint, parameters] of written) {
					const card = sky130.card(device, "tt", sky130.bin(device, narrow, short));
					let worst = 0;
					for (const [name, terms] of Object.entries(parameters)) {
						// Against its largest: one of them is 0 at a corner of its bin.
						let [apart, largest] = [0, 0];
						for (const [width, length] of [[narrow, short], [narrow, long], [wide, short], [wide, long], [(narrow + wide) / 2, (short + long) / 2]]) {
							const [by_length, by_width] = [1 / (length - 2 * lint), 1 / (width - 2 * wint)];
							const theirs = terms[0] + terms[1] * by_length + terms[2] * by_width + terms[3] * by_length * by_width;
							const ours = card[name] + (card['l' + name] || 0) * by_length + (card['w' + name] || 0) * by_width + (card['p' + name] || 0) * by_length * by_width;
							apart = max(apart, abs(ours - theirs));
							largest = max(largest, abs(theirs));
						}
						worst = max(worst, apart / largest);
					}
					checks.push(near(device + ", W " + narrow * 1e6 + " to " + wide * 1e6 + " µm, L " + short * 1e9 + " to " + long * 1e9 + " nm: its worst parameter", worst, 0, 1e-9, "none"), same("Its LINT and WINT", card.lint + ' ' + card.wint, lint + ' ' + wint));
				}

				// By the kit's formula for what a corner's threshold becomes at a size, at W 1 µm and L 0.15 µm.
				const grown = (0.008 * 8 / 0.15 + 0.992) * (0.035 * 7 / 1 + 0.965) * (0.001 * 56 / 0.15 + 0.999);
				const [fast, typical] = [sky130.card("nfet_01v8", "ff", 4), sky130.card("nfet_01v8", "tt", 4)];
				checks.push(
					near("ff takes from the NMOS' threshold 15 mV, grown for its size", sky130.shift("nfet_01v8", "ff", 1e-6, 0.15e-6), -0.015 * grown, 1e-15, "volt"), near("sf 27 mV", sky130.shift("nfet_01v8", "sf", 1e-6, 0.15e-6), -0.027 * grown, 1e-15, "volt"),
					near("ff's channel is shorter by twice 5.5 nm", fast.lint - typical.lint, 5.5e-9, 1e-20, "meter"), near("And wider by twice 22.5 nm", typical.wint - fast.wint, 22.5e-9, 1e-20, "meter"),
					near("Its junctions hold 1.13 of 1.35 mF/m²", fast.cjs / typical.cjs, 1.13 / 1.35, 1e-12, "none"), near("Its overlaps are of a thinner oxide, 4.0 nm for 4.148 nm", fast.cgso / typical.cgso, 4.148 / 4, 1e-12, "none")
				);
				let count = 0;
				const wrong = [];
				for (const [device, { l, w }] of Object.entries(tables.devices)) {
					const supply = device.includes("01v8") ? 1.8 : device.includes("03v3") ? 3.3 : 5;
					for (const { value: corner } of sky130.corners)
						for (let row = 0; row < w.length - 1; row++)
							for (let column = 0; column < l.length - 1; column++) {
								const [width, length] = [sqrt(w[row] * w[row + 1]), sqrt(l[column] * l[column + 1])];
								const [on, off] = [drain_current(device, corner, width, length, supply, supply), drain_current(device, corner, width, length, 0, supply)];
								count++;
								if (!(on > 0) || !(off > 0) || !(on > off)) wrong.push(device + ' ' + corner + ' ' + width + ' ' + length);
							}
				}
				checks.push(same("Bins at five corners, that do not conduct or leak", wrong.slice(0, 4).join("; "), ''), check("How many there are", count > 1500, count, "over 1500"));
				return checks;
			}
		},
		{
			id: "chip_edges",
			group: "Chip transistors",
			title: "Few currents jump where two sizes' models meet",
			about: "SkyWater's continuous models give both sides of the edge between two bins the same parameters, but for a few. So the current at each edge of each transistor is what those of two transistors a little narrower or shorter lead to: on, half on, at 50 mV and off, within 2 %. Two kinds jump in the kit itself, as they do in ngspice: the native one of 3.3 V at 600 nm, by 7 % on and 60 % off, and the PMOS of 5 V where it is 0.75 µm wide, off by two thirds.",
			run: () => {
				const checks = [];
				// Below an edge by more than the 1 nm that still counts as on it.
				const hair = 1.001e-9;
				for (const [device, { l, w }] of Object.entries(tables.devices)) {
					const supply = device.includes("01v8") ? 1.8 : device.includes("03v3") ? 3.3 : 5;
					const [on, off] = [{ jump: 0, where: '' }, { jump: 0, where: '' }];
					let edges = 0;
					const compare = (width, length, narrower, shorter) => {
						edges++;
						for (const [gate, drain, worst] of [[supply, supply, on], [supply / 2, supply, on], [supply, 0.05, on], [0, supply, off]]) {
							const [at, near_it, further] = [drain_current(device, "tt", width, length, gate, drain), drain_current(device, "tt", width - narrower, length - shorter, gate, drain), drain_current(device, "tt", width - 2 * narrower, length - 2 * shorter, gate, drain)];
							const jump = abs(at / (near_it * near_it / further) - 1);
							if (jump <= worst.jump) continue;
							worst.jump = jump;
							worst.where = (width * 1e6).toFixed(2) + " / " + (length * 1e6).toFixed(2) + " µm";
						}
					};
					for (const width of w.slice(1, -1))
						for (const length of l.slice(0, -1)) compare(width, length * 1.02, hair, 0);
					for (const length of l.slice(1, -1))
						for (const width of w.slice(0, -1)) compare(width * 1.02, length, 0, hair);
					const [most_on, most_off] = device === "nfet_03v3_nvt" ? [0.08, 0.61] : device === "pfet_g5v0d10v5" ? [0.04, 0.67] : [0.02, 0.02];
					checks.push({ label: device + ", " + edges + " edges, on, worst at " + on.where, value: on.jump, limit: most_on, unit: "none", passed: on.jump <= most_on }, { label: "Off, worst at " + off.where, value: off.jump, limit: most_off, unit: "none", passed: off.jump <= most_off });
				}
				return checks;
			}
		},
		{
			id: "chip_sizes",
			group: "Chip transistors",
			title: "The sizes that a chip transistor may have",
			about: "The kit has models for the lengths and the widths of one finger that SkyWater measured. A part refuses any other, in its fields and in a file, and says what it may be. Another kind brings its own shortest length where the one before was at its shortest, or where the length has no model there; any other length stays.",
			run: () => {
				const checks = [];
				const refuses = (type, changes, words) => {
					const said = parts.types[type].valid(values_of(type, changes));
					checks.push(same(type + ", " + JSON.stringify(changes), said === null ? "taken" : said, words));
				};
				refuses("nmos_sky130", {}, "taken");
				refuses("nmos_sky130", { width: 0.42e-6 }, "taken");
				refuses("nmos_sky130", { width: 1e-6, fingers: 3 }, "Each finger is 333.3 nm wide, and SkyWater's models of this kind, 1.8 V, are for 420 nm to 1.01 mm.");
				refuses("nmos_sky130", { device: "nfet_g5v0d10v5" }, "SkyWater's models of this kind, 5 V, are for lengths from 500 nm to 20.2 µm, not 150 nm.");
				refuses("nmos_sky130", { device: "nfet_03v3_nvt", length: 1e-6 }, "SkyWater's models of this kind, 3.3 V native, are for lengths from 500 nm to 908 nm, not 1 µm.");
				refuses("pmos_sky130", { device: "pfet_01v8_lvt", length: 0.18e-6 }, "SkyWater's models of this kind, 1.8 V low threshold, are for lengths from 350 nm to 20.2 µm, not 180 nm.");
				refuses("nmos_sky130", { fingers: 1.5 }, "Its fingers must be a whole number.");
				refuses("nmos_sky130", { parallel: 2.5 }, "How many are in parallel must be a whole number.");
				// Outside a field's own range: the sizes of this kind, with these fingers.
				const outside = (type, changes, words) => checks.push(same(type + ", " + JSON.stringify(changes), parts.problem(type, values_of(type, changes)), words));
				outside("nmos_sky130", { length: 0.1e-6 }, "Length, L must be from 150 nm to 20.2 µm.");
				outside("nmos_sky130", { device: "nfet_g5v0d10v5", length: 0.1e-6 }, "Length, L must be from 500 nm to 20.2 µm.");
				outside("nmos_sky130", { width: 0.3e-6 }, "Width, W must be from 420 nm to 1.01 mm.");
				outside("nmos_sky130", { width: 0.3e-6, fingers: 2 }, "Width, W must be from 840 nm to 2.02 mm.");
				outside("nmos_sky130", { width: 0.3e-6, fingers: 0 }, "Width, W must be from 420 nm to 1.01 mm.");
				outside("nmos_sky130", { width: 4.2e-6, fingers: 0 }, "Fingers, NF must be from 1 to 10.");

				const kind = parts.types.nmos_sky130.values[0];
				const length_for = (changes, device) => {
					const { length } = kind.also(values_of("nmos_sky130", changes), device);
					return length === undefined ? "as it was" : length * 1e9 + " nm";
				};
				checks.push(
					same("From 1.8 V at 150 nm to 5 V", length_for({}, "nfet_g5v0d10v5"), "500 nm"), same("From 1.8 V at 1 µm to 5 V", length_for({ length: 1e-6 }, "nfet_g5v0d10v5"), "as it was"),
					same("From 5 V at 500 nm to 1.8 V", length_for({ device: "nfet_g5v0d10v5", length: 0.5e-6 }, "nfet_01v8"), "150 nm"), same("From 1.8 V at 2 µm to 3.3 V native", length_for({ length: 2e-6 }, "nfet_03v3_nvt"), "500 nm")
				);

				// In a file, typed as a person would, and one that the kit has no model for.
				const opened = (values) => circuit.read({ format: circuit.format, version: circuit.version, parts: [{ id: "M1", type: "nmos_sky130", x: 0, y: 0, values: values }] });
				const typed = opened({ W: "2 µm", l: "150n", nf: 2, model: "sky130_fd_pr__nfet_01v8_lvt" });
				const [{ values }] = typed.document.parts;
				checks.push(same("A file's W, L, NF and the kit's own name", [values.width, values.length, values.fingers, values.device].join(' '), "0.000002 1.5e-7 2 nfet_01v8_lvt"));
				const [narrow, short] = [opened({ width: 0.3e-6 }), opened({ device: "nfet_g5v0d10v5" })];
				checks.push(check("A file with W 0.3 µm: told of", narrow.notes.length > 0, narrow.notes.join(' ') || "nothing", "a note"), same("And its size", narrow.document.parts[0].values.width, 1e-6), same("A file with the 5 V one, without its length", short.notes.join(' '), "These values were out of range, unreadable or did not fit together, so they took their defaults: M1: SkyWater's models of this kind, 5 V, are for lengths from 500 nm to 20.2 µm, not 150 nm."), same("And what it is then", short.document.parts[0].values.device, "nfet_01v8"));
				return checks;
			}
		},
		{
			id: "chip_jumps",
			group: "Chip transistors",
			title: "Sizes at which SkyWater's numbers jump",
			about: "The kit's numbers were fitted at some widths and lengths. Between them two of the nine kinds have sizes whose current no neighbour has: a 5 V PMOS 3 µm wide carries three quarters more at 505 nm than at 500 nm, and a high-threshold PMOS 420 nm wide and long does not switch off in the slow corner. ngspice says the same with the kit's own files. The tool computes it as it is, and warns. It must not warn at any other size: none of the other seven kinds, and none of the examples' at any corner.",
			source: "ngspice-47 with SkyWater's kit, commit " + tables.commit.slice(0, 7) + ": .dc at 27 °C with RELTOL 1e-9, and with the drain and the source of the tool's part (ChipParts.diffusions)",
			run: () => {
				const checks = [];
				const drawn = (type, changes, supply, gate, corner = null) => {
					const document = held(type, changes, [supply - gate, 0, supply, supply]);
					if (corner) document.settings.corner = corner;
					document.settings.options = { reltol: 1e-6 };
					return document;
				};
				const current = (...given) => -solved(drawn("pmos_sky130", ...given)).engine.measure("M1").current;
				const thick = (length) => ({ device: "pfet_g5v0d10v5", width: 3e-6, length: length });
				const high = { device: "pfet_01v8_hvt", width: 0.42e-6, length: 0.42e-6 };
				checks.push(
					near("5 V PMOS, 3 µm / 500 nm, fully on", current(thick(0.5e-6), 5, 5), 1.00787233e-3, 2e-9, "ampere"),
					near("At 505 nm", current(thick(0.505e-6), 5, 5), 1.7723158e-3, 2e-9, "ampere"),
					near("At 550 nm", current(thick(0.55e-6), 5, 5), 9.28131676e-4, 2e-9, "ampere"),
					near("High threshold, 420 nm / 420 nm in the slow corner, on", current(high, 1.8, 1.8, "ss"), 2.02724477e-5, 2e-11, "ampere"),
					near("And with its gate at its source", current(high, 1.8, 0, "ss"), 1.88022549e-5, 2e-11, "ampere")
				);

				const said = (...given) => warnings_of(drawn("pmos_sky130", ...given)) || "nothing";
				checks.push(
					same("Said at 500 nm", said(thick(0.5e-6), 5, 5), "nothing"),
					same("At 505 nm", said(thick(0.505e-6), 5, 5), "M1: SkyWater's numbers jump at this size. Fully on, it carries 1.9 times the current that the sizes around it suggest, and ngspice computes the same from them. They are in line at a length of 500 nm, or a width of 7 µm."),
					same("Of the high threshold one", said(high, 1.8, 0, "ss"), "M1: SkyWater's numbers jump at this size in this corner, NMOS slow, PMOS slow. It does not switch off: with its gate at its source it carries 19 µA, and ngspice computes the same from them. They are in line at a length of 250 nm, or a width of 550 nm."),
					same("In the typical corner", said(high, 1.8, 0), "nothing"),
					same("Four fingers of 5 µm / 150 nm in the fast corner", said({ device: "pfet_01v8_hvt", width: 20e-6, fingers: 4 }, 1.8, 1.8, "ff"), "M1: SkyWater's numbers jump at this size in this corner, NMOS fast, PMOS fast. Fully on, it carries 0.5 times the current that the sizes around it suggest, and ngspice computes the same from them. They are in line at a length of 180 nm, or fingers of 7 µm.")
				);
				const pasted = parts.create("spice_netlist", 0, 0, []);
				pasted.values.netlist = ".subckt THREE d g s b\nXM1 d g s b sky130_fd_pr__pfet_g5v0d10v5 W=3 L=0.505\nXM2 d g s b sky130_fd_pr__pfet_g5v0d10v5 W=3 L=0.5\nXM3 d g s b sky130_fd_pr__pfet_g5v0d10v5 W=12 L=0.51 nf=4\n.ends";
				checks.push(says("In a pasted netlist", chip_parts.jumping(pasted, parts.elements(pasted, [1, 2, 3, 3], {})), "Its XM1: SkyWater's numbers jump at this size. ", " The same is so for 1 more of its transistors."));

				// Each kind over its whole range, in steps of an eighth, at every corner.
				const found = new Map();
				let count = 0;
				for (const { value: corner } of sky130.corners)
					for (const device of Object.keys(tables.devices)) {
						const { shortest, longest, narrowest } = sky130.sizes(device);
						for (let length = shortest; length <= longest; length *= 1.125)
							for (let width = narrowest; width <= 20e-6; width *= 1.125) {
								count++;
								if (sky130.jump(device, corner, width, length) !== null) found.set(device, (found.get(device) || 0) + 1);
							}
					}
				checks.push(same("Of " + count + " sizes and corners, those that jump are of", Array.from(found.keys()).sort().join(", "), "pfet_01v8_hvt, pfet_g5v0d10v5"));
				let warned = '';
				for (const id of ["chip_inverter", "chip_ring", "chip_offset"])
					for (const { value: corner } of sky130.corners) {
						const { document } = example(id);
						document.settings.corner = corner;
						warned += warnings_of(document);
					}
				checks.push(same("Said of the three examples in the five corners", warned || "nothing", "nothing"));
				return checks;
			}
		},
		{
			id: "chip_elements",
			group: "Chip transistors",
			title: "What a chip transistor on the board becomes",
			about: "The areas and the edges of its drains and sources are those that xschem's symbols for this kit work out, by the formulas of a netlist that xschem writes, read here by the tool's own reader. Two in parallel carry what two parts do, side by side. With two fingers it carries the same, but for the edges of its channels, and its drain, which both share, has half the area.",
			source: "xschem_sky130, sky130_fd_pr/nfet_01v8.sym (Copyright 2021 Stefan Frederik Schippers, Apache License 2.0)",
			run: () => {
				const checks = [];
				for (const [width, fingers, parallel] of [[1, 1, 1], [4, 2, 1], [7.5, 3, 2], [12, 8, 4]]) {
					const { elements } = spice.flatten(spice.parse(".subckt S D G S B\nXM1 D G S B sky130_fd_pr__nfet_01v8 L=0.15 W=" + width + " nf=" + fingers + " ad='int((nf+1)/2) * W/nf * 0.29' as='int((nf+2)/2) * W/nf * 0.29' pd='2*int((nf+1)/2) * (W/nf + 0.29)'\n+ ps='2*int((nf+2)/2) * (W/nf + 0.29)' nrd='0.14 / W' nrs='0.14 / W' sa=0 sb=0 sd=0 mult=" + parallel + " m=" + parallel + "\n.ends"), 'S', { id: 'X', nodes: [1, 2, 3, 4] });
					const theirs = elements[0];
					const document = held("nmos_sky130", { width: width * 1e-6, fingers: fingers, parallel: parallel }, [1.8, 1.8, 0, 0]);
					const ours = element_of(circuit.compile(document), "M1");
					let worst = 0;
					for (const key of ['w', 'l', "nf", 'm', "ad", "as", "pd", "ps", "nrd", "nrs"]) worst = max(worst, abs(ours[key] / theirs[key] - 1));
					checks.push(near("W " + width + " µm, " + fingers + " fingers, " + parallel + " in parallel: its worst number against xschem's", worst, 0, 1e-12, "none"));
				}
				const current = (list) => {
					const run = solved(joined(list.concat([source(1.8, 'g'), source(1.2, 'd')])));
					let sum = 0;
					for (const { id, kind } of run.compiled.netlist.elements)
						if (kind === "bsim4") sum += run.engine.measure(id).current;
					return sum;
				};
				const ends = ['g', 'd', "ground", "ground"];
				const [one, two, both] = [current([["nmos_sky130", {}, ends]]), current([["nmos_sky130", {}, ends], ["nmos_sky130", {}, ends]]), current([["nmos_sky130", { parallel: 2 }, ends]])];
				checks.push(near("Two parts carry twice what one does", two / one, 2, 1e-9, "none"), near("One with two in parallel does too", both / two, 1, 1e-9, "none"));
				const [wide, fingered] = [current([["nmos_sky130", { width: 4e-6 }, ends]]), current([["nmos_sky130", { width: 4e-6, fingers: 2 }, ends]])];
				checks.push(near("4 µm in two fingers against one", fingered / wide, 1, 0.05, "none"));
				const [{ ad: whole }, { ad: shared }] = [chip_parts.diffusions(4e-6, 1), chip_parts.diffusions(4e-6, 2)];
				checks.push(near("Its drain's area in two fingers", shared / whole, 0.5, 1e-12, "none"));
				return checks;
			}
		},
		{
			id: "chip_body",
			group: "Chip transistors",
			title: "The body of a chip transistor",
			about: "It is an end of its own. On nothing, the circuit's warnings say where it belongs. Raised above the source it lowers the threshold, below it raises it. A probe reads its current: at rest that of the source which holds it, while its junction to the transistor's source conducts, at 0.6 V, and while it does not; the four currents add up to zero; and at a frequency and as noise what an analysis finds for the source which holds it.",
			run: () => {
				const checks = [];
				const loose = joined([["nmos_sky130", {}, ['g', 'd', "ground", null]], source(1.8, 'g'), source(1.8, 'd')]);
				checks.push(says("On nothing", warnings_of(loose), "M1: Its body is on nothing. It is the chip's own silicon: join it to ground, or to its source."));
				const well = joined([["pmos_sky130", {}, ['g', "ground", 'v', null]], source(0, 'g'), source(1.8, 'v')]);
				checks.push(says("A PMOS'", warnings_of(well), "M1: Its body is on nothing. It is the well that the transistor lies in: join it to the supply, or to its source."), same("Joined", warnings_of(held("nmos_sky130", {}, [1.8, 1.8, 0, 0])), ''));

				const threshold = (body) => {
					const { engine } = solved(held("nmos_sky130", {}, [0.9, 1.8, 0, body]));
					return engine.measure("M1").channel.threshold;
				};
				checks.push(check("Its threshold with the body at 0.3, 0 and −1 V", threshold(0.3) < threshold(0) && threshold(0) < threshold(-1), threshold(0.3).toFixed(4) + ", " + threshold(0).toFixed(4) + ", " + threshold(-1).toFixed(4), "rises"));

				// V4 holds the body: what flows into it comes out of V4's plus end.
				for (const [type, volts, words] of [["nmos_sky130", [0.4, 1.8, 0, 0.6], "its junction on"], ["nmos_sky130", [1.8, 1.8, 0, -1.8], "its junction off"], ["pmos_sky130", [-0.4, -1.8, 0, -0.6], "its junction on"]]) {
					const run = solved(held(type, { width: 5e-6 }, volts));
					const [into, from] = [read(run, { kind: "current", part: "M1", terminal: 4 }), -run.engine.measure("V4").current];
					let sum = 0;
					for (let terminal = 1; terminal <= 4; terminal++) sum += read(run, { kind: "current", part: "M1", terminal: terminal });
					checks.push(near(type + ", " + words + ": into its body, against its source's", into / from, 1, 1e-6, "none"), near("Its four currents together, of its drain's", sum / run.engine.measure("M1").current, 0, 1e-9, "none"));
				}

				const document = held("nmos_sky130", { width: 5e-6 }, [0.9, 1.2, 0, -0.2]);
				document.probes = [{ id: "P1", kind: "current", part: "M1", terminal: 4 }, { id: "P2", kind: "current", part: "V4", terminal: 1 }, { id: "P3", kind: "current", part: "M1", terminal: 2 }];
				const run = (setup) => work.finish(lookup, analyses.work(document, circuit.compile(document), setup)).steps[0].result;
				const { responses } = run({ analysis: "ac", input: "V1", frequency: { from: 1e6, to: 1e10, points: 5, scale: "decade" }, outer: null });
				let [apart, largest] = [0, 0];
				for (const [index, real] of responses[0].real.entries()) {
					const size = Math.hypot(real, responses[0].imaginary[index]);
					apart = max(apart, Math.hypot(real + responses[1].real[index], responses[0].imaginary[index] + responses[1].imaginary[index]) / size);
					largest = max(largest, size);
				}
				checks.push(near("At 1 MHz to 10 GHz, its current against its source's", apart, 0, 1e-9, "none"), check("At 10 GHz, for each volt at the gate", largest > 1e-7, largest, "over 0.1 µA"));
				const noise = run({ analysis: "noise", input: null, refer: "output", frequency: { from: 1e3, to: 1e9, points: 5, scale: "decade" }, outer: null });
				let [differs, least] = [0, Infinity];
				const [of_body, of_source] = [noise.outputs[0], noise.outputs[1]];
				for (const [index, density] of of_body.density.entries()) {
					differs = max(differs, abs(density / of_source.density[index] - 1));
					least = Math.min(least, density);
				}
				checks.push(near("The noise of its current against its source's", differs, 0, 1e-9, "none"), check("Its least", least > 0, least, "over 0"));
				return checks;
			}
		},
		{
			id: "chip_limits",
			group: "Chip transistors",
			title: "The voltages between which SkyWater's models hold",
			about: "Past them the part says so, with the voltage and what the model goes up to, for each kind and for a PMOS the other way round; at them it says nothing. The junctions of the body have 0.1 V more, as some kinds are given none at all. It counts only what lasts 1 ns: a gate's edge pushes its neighbours past the supply for some picoseconds, and an overshoot of 0.1 ns is none.",
			source: `SkyWater SKY130 PDK documentation, Device Details, "Operating Voltages where SPICE models are valid" of each transistor`,
			run: () => {
				const checks = [];
				const told = (document, seconds = 5e-9, step = 5e-11) => {
					const { passed, compiled } = simulate(document, [], [{ run: seconds }], step);
					const said = [];
					for (const { part, index, value, steady } of passed) said.push(part + ": " + parts.damage_text(parts.limits(compiled.whole.simulated.get(part))[index], value, steady));
					return said.join(' ');
				};
				const holds = " past that a real one does something else than what is shown here.";
				const at = (type, values, volts, words) => checks.push(same(type + (values.device ? ' ' + values.device : '') + ", gate, drain, source, body at " + volts.join(", ") + " V", told(held(type, values, volts)), words));
				at("nmos_sky130", {}, [1.95, 1.95, 0, 0], '');
				at("nmos_sky130", {}, [1.8, 2.5, 0, 0], "M1: Its drain was 2.5 V from its source. SkyWater's model holds up to 1.95 V:" + holds);
				at("nmos_sky130", {}, [2.2, 1.8, 0, 0], "M1: Its gate was 2.2 V above its source. SkyWater's model holds up to 1.95 V:" + holds);
				at("pmos_sky130", {}, [-2.2, -1.8, 0, 0], "M1: Its gate was 2.2 V below its source. SkyWater's model holds up to 1.95 V:" + holds);
				at("nmos_sky130", {}, [0, 1.8, 0, 0.35], '');
				at("nmos_sky130", {}, [0, 1.8, 0, 0.5], "M1: Its body was 500 mV above its source. SkyWater's model holds up to 300 mV:" + holds + " The junction between them conducts then. In a chip that can start a latch-up, a short from the supply to ground that stays, which is not modeled.");
				at("nmos_sky130", { device: "nfet_g5v0d10v5", length: 0.5e-6 }, [5, 10, 0, 0], '');
				at("nmos_sky130", { device: "nfet_g5v0d10v5", length: 0.5e-6 }, [5.8, 5, 0, 0], "M1: Its gate was 5.8 V above its source. SkyWater's model holds up to 5.5 V:" + holds);
				const spike = (width) => joined([["nmos_sky130", {}, ['g', 'd', "ground", "ground"]], source(1.8, 'd'), ["pulse_voltage", { low: 1.8, high: 2.2, delay: 1e-9, rise: 1e-11, fall: 1e-11, width: width, period: 1e-6 }, ['g', "ground"]]]);
				checks.push(same("Its gate at 2.2 V for 0.1 ns", told(spike(1e-10)), ''), says("For 3 ns", told(spike(3e-9)), "Its gate was 2.2 V above its source."));
				checks.push(same("The example of an inverter, whose edges push Y past the supply", told(example("chip_inverter").document, 6e-9, 1e-11), ''));
				return checks;
			}
		},
		{
			id: "chip_resized",
			group: "Chip transistors",
			title: "Another size while the circuit runs",
			about: "The PMOS of the example of an inverter gets four times its width in the middle of a run: at rest, and while the output falls. The run goes on with it, every node's currents and the power still balance, and in the run's last 2 ns each net is what it is in a run that had the width from the start.",
			run: () => {
				const checks = [];
				const { document } = example("chip_inverter");
				const wide = structuredClone(document);
				for (const part of wide.parts)
					if (part.id === "M2") part.values.width = 4e-6;
				const [before, after] = [circuit.compile(document), circuit.compile(wide)];
				const changes = engine_class.changes(before.netlist, after.netlist);
				const told = [];
				for (const { id, values } of changes || []) told.push(id + ": " + Object.keys(values).join(", "));
				checks.push(same("What the engine is told of it", changes ? told.join("; ") : "another circuit", "M2: w, ad, as, pd, ps, nrd, nrs"));
				const largest = { kcl: 0, power: 0 };
				const run = (netlist, at) => {
					const engine = new engine_class(structuredClone(netlist), document.settings.options);
					engine.operating_point();
					engine.start_transient(document.settings.rate / 240);
					const rows = [];
					engine.on_sample = () => {
						const row = [engine.now];
						for (let node = 1; node < netlist.node_count; node++) row.push(engine.voltage(node));
						rows.push(row);
						const balance = engine.conservation();
						largest.kcl = max(largest.kcl, balance.kcl);
						largest.power = max(largest.power, balance.power);
					};
					if (at) {
						engine.advance(at);
						engine.set_values(changes);
					}
					// Both runs land on this moment, in the quiet before the input's next edge, so that they take the same time points over it: between two of its points the other run is taken on a straight line, and there that is off by up to a quarter of a millivolt.
					engine.schedule(5.5e-9);
					const { ok, message } = engine.advance(8e-9);
					if (!ok) throw new Error(message);
					return rows;
				};
				const direct = run(after.netlist, 0);
				for (const [label, at] of [["At rest", 4e-9], ["While its output falls", 4.13e-9]]) {
					let worst = 0;
					let place = 1;
					for (const row of run(before.netlist, at)) {
						if (row[0] < 6e-9) continue;
						while (place < direct.length - 1 && direct[place][0] < row[0]) place++;
						const [low, high] = [direct[place - 1], direct[place]];
						const share = (row[0] - low[0]) / (high[0] - low[0]);
						for (let column = 1; column < row.length; column++) worst = max(worst, abs(row[column] - low[column] - share * (high[column] - low[column])));
					}
					checks.push({ label: label + ": the furthest that a net is from the other run", value: worst, limit: 1e-6, unit: "volt", passed: worst <= 1e-6 });
				}
				for (const [label, key] of [["Currents at every node", "kcl"], ["The power's balance", "power"]]) checks.push(check(label + ", of the largest allowed", largest[key] <= 1, largest[key].toExponential(1), "1 at most"));
				return checks;
			}
		},
		{
			id: "chip_shortcuts",
			group: "Chip transistors",
			title: "A hundred of them, with what is quiet left out",
			about: "Six rows of eight inverters of SkyWater's kit, 96 transistors, of which one row moves. With the options rest and bypass, which leave out what is quiet and what hardly moved since it was last worked out, the last edge of the row comes when it comes without them, every node's currents still balance, and inverters can be explained beside the run. A transistor whose threshold is moved at rest is worked out again, though no voltage at it has changed.",
			run: () => {
				const checks = [];
				const at_most = (label, value, limit, unit) => checks.push({ label: label, value: value, limit: limit, unit: unit, passed: value <= limit });
				const elements = [voltage("VDD", 1, { shape: "dc", value: 1.8 }), voltage("VIN", 2, { shape: "pulse", v1: 0, v2: 1.8, delay: 1e-10, rise: 5e-11, fall: 5e-11, width: 1.45e-9, period: 3e-9 })];
				const outputs = [];
				for (let row = 0; row < 6; row++) {
					let input = row === 0 ? 2 : 0;
					for (let place = 0; place < 8; place++) {
						const output = 3 + outputs.length;
						elements.push(...inverter(output, input));
						outputs.push(output);
						input = output;
					}
				}
				const netlist = { node_count: 3 + outputs.length, temperature: 300.15, elements: elements };
				const [last, resting] = [outputs[7], outputs[20]];
				// Runs it for 4 ns: { engine, edges, points, kcl }, edges the moments at which the row's last output passes half the supply. during: called before it runs on.
				const run = (options, during = null) => {
					const engine = new engine_class(structuredClone(netlist), Object.assign({ gmin: chip_parts.gmin }, options));
					const kept = { engine: engine, edges: [], points: [], kcl: 0 };
					let before = null;
					engine.on_sample = (time) => {
						kept.points.push(engine.solution.slice());
						kept.kcl = max(kept.kcl, engine.conservation().kcl);
						const now = [time, engine.voltage(last)];
						if (before !== null && (before[1] < 0.9) !== (now[1] < 0.9)) kept.edges.push(before[0] + (0.9 - before[1]) / (now[1] - before[1]) * (now[0] - before[0]));
						before = now;
					};
					engine.operating_point();
					engine.start_transient(5e-11);
					for (let time = 0.3e-9; time < 4e-9; time += 0.31e-9) {
						engine.advance(time);
						if (during !== null) during(engine);
					}
					const { ok, message } = engine.advance(4e-9);
					if (!ok) throw new Error(message);
					return kept;
				};
				const whole = run({});
				checks.push(same("Edges at the end of the row", whole.edges.length, 3));
				for (const [name, options] of [["rest", { rest: true }], ["bypass", { bypass: true }], ["both", { rest: true, bypass: true }]]) {
					const { engine, edges, points, kcl } = run(options);
					const { solved, solvable, evaluations, tangents } = engine.stats;
					if (options.rest) at_most("With " + name + ": unknowns solved in an iteration, of all, %", 100 * solved / solvable, 30, "none");
					if (options.bypass) checks.push(check("With " + name + ": evaluations by a tangent", tangents > evaluations / 2, (100 * tangents / evaluations).toFixed(0) + " %", "more than 50 %"));
					let late = edges.length === whole.edges.length ? 0 : Infinity;
					for (const [place, edge] of edges.entries()) late = max(late, abs(edge - whole.edges[place]));
					at_most("With " + name + ": largest change of an edge's moment", late, 1e-12, "second");
					at_most("With " + name + ": KCL at every node, every point", kcl, 1, "none");
					// The same run once more, asked at 12 moments for an inverter that moves and one that rests.
					let [most, refused] = [0, 0];
					const asked = run(options, (one) => {
						for (const node of [outputs[3], resting]) {
							const { why, meets } = notes_class.explain(one, { elements: ['N' + node], node: node, groups: [['N' + node], ['P' + node], ['C' + node], ['N' + (node + 1), 'P' + (node + 1)]] });
							if (why !== null) refused++;
							else most = max(most, abs(meets.sum) / meets.allowed);
						}
					});
					checks.push(same("With " + name + ": explanations refused", refused, 0));
					at_most("With " + name + ": KCL at the nets that are explained", most, 1, "none");
					checks.push(check("With " + name + ": the run is the same without the questions", JSON.stringify(asked.points) === JSON.stringify(points), "yes", "yes"));
				}

				// A transistor at the end of 10 kΩ whose threshold goes down by 50 mV at rest, which moves no voltage at it, or is there from the start.
				const amplifier = (moved) => ({ node_count: 4, temperature: 300.15, elements: [voltage("V1", 1, { shape: "dc", value: 1.8 }), voltage("V2", 2, { shape: "dc", value: 0.8 }), { id: "R1", kind: "resistor", nodes: [1, 3], resistance: 10000 }, Object.assign(transistor("M1", [3, 2, 0, 0], "nfet_01v8", 1e-6), { delvto: moved })] });
				const ends = [];
				for (const [moved, later] of [[0, null], [0, -0.05], [-0.05, null]]) {
					const engine = new engine_class(amplifier(moved), { bypass: true });
					engine.operating_point();
					engine.start_transient(1e-10);
					engine.advance(1e-8);
					if (later !== null) engine.set_values(engine_class.changes(amplifier(moved), amplifier(later)));
					engine.advance(2e-8);
					ends.push(engine.voltage(3));
				}
				checks.push(check("How far a threshold 50 mV lower takes the drain down", ends[0] - ends[2] > 0.1, ((ends[0] - ends[2]) * 1000).toFixed(0) + " mV", "more than 100 mV"));
				at_most("The same, where it is lowered at rest: from where a circuit that began with it has the drain", abs(ends[1] - ends[2]), 1e-4, "volt");
				return checks;
			}
		},
		{
			id: "chip_balance",
			group: "Chip transistors",
			title: "Long rings, and a balance that is not stable",
			about: "Rings of 31, 101 and 513 inverters of SkyWater's kit have the operating point that one has whose output is its own input. Each amplifies the one before it there, so the solver has to choose its pivots with care (Sparse.js). A ring of 31 begins to oscillate by itself, and takes 31 / 11 of the period that one of 11 has. The option rest changes no more of its period than a thousandth, at a RELTOL of 1e-4: at 1e-3 the time points come at the same places of each period, so their errors do not average out, and the period is up to 0.3 % off with the option and without it. Two inverters that feed each other begin at their balance, beside twenty at rest, and leave it when they are pushed: with the option rest at the same moment as without it, while the others are left out.",
			run: () => {
				const checks = [];
				const at_most = (label, value, limit, unit) => checks.push({ label: label, value: value, limit: limit, unit: unit, passed: value <= limit });
				const supply = voltage("VDD", 1, { shape: "dc", value: 1.8 });
				const at_rest = (count, options = {}) => {
					const elements = [supply];
					for (let place = 0; place < count; place++) elements.push(...inverter(2 + place, 2 + (place + count - 1) % count));
					const engine = new engine_class({ node_count: 2 + count, temperature: 300.15, elements: elements }, Object.assign({ gmin: chip_parts.gmin }, options));
					const { ok, message } = engine.operating_point();
					if (!ok) throw new Error(count + " in a ring: " + message);
					return engine;
				};
				const balance = at_rest(1).voltage(2);
				for (const count of [31, 101, 513]) {
					const engine = at_rest(count);
					let furthest = 0;
					for (let node = 2; node < 2 + count; node++) furthest = max(furthest, abs(engine.voltage(node) - balance));
					at_most(count + " in a ring: furthest from " + balance.toFixed(4) + " V, that of one on itself", furthest, 1e-6, "volt");
				}

				// The last period before the end, by the rising edges of the first output at half the supply.
				const period = (count, options, stop) => {
					const engine = at_rest(count, options);
					const edges = [];
					let before = null;
					engine.on_sample = (time) => {
						const now = [time, engine.voltage(2)];
						if (before !== null && before[1] < 0.9 && now[1] >= 0.9) edges.push(before[0] + (0.9 - before[1]) / (now[1] - before[1]) * (time - before[0]));
						before = now;
					};
					engine.start_transient(5e-11);
					const { ok, message } = engine.advance(stop);
					if (!ok) throw new Error(message);
					return edges[edges.length - 1] - edges[edges.length - 2];
				};
				const short = period(11, {}, 6e-9);
				const long = period(31, {}, 8e-9);
				at_most("31 in a ring: period against 31 / 11 of that of 11, " + (long * 1e12).toFixed(0) + " ps", abs(long / short * 11 / 31 - 1), 0.01, "none");
				at_most("The same with rest, at a RELTOL of 1e-4", abs(period(31, { rest: true, reltol: 1e-4 }, 8e-9) / period(31, { reltol: 1e-4 }, 8e-9) - 1), 0.001, "none");

				// Pushed by 2 µA for 20 ps after 50 ps, before rounding errors make it leave by itself: when the first output is 0.2 V from where it began, what both end at, and how much was solved.
				const leaves = (options) => {
					const elements = [supply, ...inverter(2, 3), ...inverter(3, 2), { id: "I1", kind: "source", type: "current", nodes: [0, 2], waveform: { shape: "pulse", v1: 0, v2: 2e-6, delay: 5e-11, rise: 1e-12, fall: 1e-12, width: 2e-11, period: 1 } }];
					for (let place = 0; place < 20; place++) elements.push(...inverter(4 + place, place === 0 ? 0 : 3 + place));
					const engine = new engine_class({ node_count: 24, temperature: 300.15, elements: elements }, Object.assign({ gmin: chip_parts.gmin }, options));
					let left = Infinity;
					let start = null;
					let before = null;
					engine.on_sample = (time) => {
						const now = [time, engine.voltage(2)];
						if (start === null) start = now[1];
						else if (left === Infinity && now[1] - start > 0.2) left = before[0] + (start + 0.2 - before[1]) / (now[1] - before[1]) * (time - before[0]);
						before = now;
					};
					engine.operating_point();
					engine.start_transient(5e-11);
					const { ok, message } = engine.advance(5e-9);
					if (!ok) throw new Error(message);
					return { start: start, left: left, ends: engine.voltage(2).toFixed(2) + " and " + engine.voltage(3).toFixed(2), solved: 100 * engine.stats.solved / engine.stats.solvable };
				};
				const whole = leaves({});
				const part = leaves({ rest: true });
				at_most("A latch: how far from its balance it begins", abs(whole.start - balance), 1e-6, "volt");
				checks.push(same("A latch: what it ends at with rest, V", part.ends, "1.80 and 0.00"));
				at_most("A latch: how much later or earlier it leaves with rest", abs(part.left - whole.left), 1e-12, "second");
				at_most("A latch: unknowns solved in an iteration with rest, of all, %", part.solved, 30, "none");
				return checks;
			}
		},
		{
			id: "chip_sweeps",
			group: "Chip transistors",
			title: "A sweep of its width, its length and its fingers",
			about: "Each starts within the sizes that the kit has models for, which its kind and its other values narrow, and a size out of them is refused before the sweep runs. The current at 40 widths and 40 lengths is that of the same transistor alone. A frequency response with a number of fingers that is none tells it of that curve, and draws the others.",
			run: () => {
				const checks = [];
				const probed = (type, values) => {
					const document = held(type, values, [1.8, 1.8, 0, 0]);
					document.settings.options = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };
					document.probes.push({ id: "P1", kind: "current", part: "M1", terminal: 2 });
					return document;
				};
				const entry = (type, values, key) => {
					const document = probed(type, values);
					for (const variable of curves.variables(document, circuit.compile(document)))
						if (variable.key === "M1." + key) return curves.entry(variable, curves.points);
					return null;
				};
				const range = (label, type, values, key, expected) => {
					const { from, to, scale, list } = entry(type, values, key);
					checks.push(same(label, list ? list.join(", ") : (from * 1e6).toFixed(3) + " to " + (to * 1e6).toFixed(3) + ", " + scale, expected));
				};
				range("A new sweep of an NMOS 1 µm wide, its width in µm", "nmos_sky130", {}, "width", "0.420 to 10.000, log");
				range("Its length", "nmos_sky130", {}, "length", "0.150 to 1.500, log");
				range("Its fingers, 0.42 µm each at least", "nmos_sky130", {}, "fingers", "1, 2");
				range("How many are in parallel", "nmos_sky130", {}, "parallel", "1, 2, 4, 8");
				range("The width of four fingers, 5 µm together", "nmos_sky130", { width: 5e-6, fingers: 4 }, "width", "1.680 to 50.000, log");
				range("The length of a low-threshold PMOS", "pmos_sky130", { device: "pfet_01v8_lvt", length: 0.35e-6 }, "length", "0.350 to 3.500, log");

				const sweep = (values, inner, outer = null) => {
					const document = probed("nmos_sky130", values);
					return work.finish(lookup, analyses.work(document, circuit.compile(document), { analysis: "dc", inner: Object.assign({ part: "M1" }, inner), outer: outer ? Object.assign({ part: "M1" }, outer) : null }));
				};
				for (const [key, from, to] of [["width", 0.42e-6, 100e-6], ["length", 0.15e-6, 20.2e-6]]) {
					const { steps } = sweep({}, { value: key, from: from, to: to, points: 40, scale: "log" });
					const { x, ys } = steps[0].curve;
					let worst = 0;
					for (const [index, value] of x.entries()) worst = max(worst, abs(ys[0][index] / solved(probed("nmos_sky130", { [key]: value })).engine.measure("M1").current - 1));
					checks.push({ label: "40 sizes of its " + key + ", each against it alone", value: worst, limit: 1e-8, unit: "none", passed: x.length === 40 && worst <= 1e-8 });
				}
				const refused = (label, words, ...asked) => checks.push(same(label, sweep(...asked).problem, words));
				refused("A length up to 25 µm", "The sweep: M1 length, L goes from 150 nm to 20.2 µm.", {}, { value: "length", from: 1e-6, to: 25e-6, points: 5, scale: "linear" });
				refused("Half a finger more", "The sweep: M1 fingers, NF 1.5 is none that M1 can have. Its fingers must be a whole number.", {}, { value: "fingers", scale: "list", list: [1, 1.5, 2] });
				refused("A width that one finger can have and four cannot", "The sweep, with M1 fingers, NF 4: M1 width, W 1 µm is none that M1 can have. Each finger is 250 nm wide, and SkyWater's models of this kind, 1.8 V, are for 420 nm to 1.01 mm.", { width: 4e-6 }, { value: "width", scale: "list", list: [1e-6, 2e-6] }, { value: "fingers", scale: "list", list: [1, 4] });
				const document = probed("nmos_sky130", { width: 2e-6 });
				const outcome = work.finish(lookup, analyses.work(document, circuit.compile(document), { analysis: "ac", input: "V1", frequency: { from: 1e3, to: 1e6, points: 1, scale: "decade" }, outer: { part: "M1", value: "fingers", scale: "list", list: [1, 2.5, 4] } }));
				const told = [];
				for (const { problem, curve } of outcome.steps) told.push(problem || "a curve of " + curve.x.length);
				checks.push(same("A frequency response at 1, 2.5 and 4 fingers", told.join("; "), "a curve of 4; M1: Its fingers must be a whole number.; a curve of 4"));
				return checks;
			}
		},
		{
			id: "chip_cold",
			group: "Chip transistors",
			title: "A cold chip whose supply is almost off",
			about: "All that holds a gate's output then is what leaks through its transistors, 1.4e-14 S at −40 °C, and GMIN, at 1 fS as a chip's circuits have it. A solver that takes less than SPICE's PIVTOL, 1e-13, for nothing calls that a node which nothing holds. The smallest inverter of SkyWater's cells, its input at 0 V, at seven supplies from 50 mV on, against ngspice to 5 µV: what rounding hides in the 30 Ω of a drain, some 1e-18 A, would move the output by a hundred times as much, if the equation of that end were not taken together with the one inside it (Engine.js). What a frequency response has at 10 µHz against the slope of a sweep, to 1 %. The example Inverter inside a chip with its supply swept from 0 V, at −40, 42.5 and 125 °C. And a node that nothing holds is told of as before.",
			source: "ngspice-47 with SkyWater's kit, commit " + tables.commit.slice(0, 7) + ": .dc with RELTOL 1e-6, VNTOL 1e-9, ABSTOL 1e-18 and GMIN 1e-15, and with nrd = nrs = 0, as with a drain's resistance its own rounding leaves the output up to 22 mV off",
			run: () => {
				const checks = [];
				const inverter = (supply) => {
					const document = joined([["nmos_sky130", { width: 0.65e-6 }, ["ground", 'y', "ground", "ground"]], ["pmos_sky130", { device: "pfet_01v8_hvt", width: 1e-6 }, ["ground", 'y', 'v', 'v']], source(supply, 'v')]);
					document.settings.temperature = -40;
					document.settings.options = { gmin: chip_parts.gmin };
					const [x, y] = parts.terminals(document.parts[0])[1];
					document.probes = [{ id: "P1", x: x, y: y }];
					return document;
				};
				for (const [supply, theirs] of [[0.05, 0.021147324], [0.1, 0.044523295], [0.15, 0.070696328], [0.2, 0.11034662], [0.25, 0.21070748], [0.3, 0.29459174], [0.4, 0.39984519]]) {
					const document = inverter(supply);
					checks.push(near("The output at a supply of " + supply + " V", read(solved(document), document.probes[0]), theirs, 5e-6, "volt"));
				}

				const document = inverter(0.3);
				const run = (setup) => work.finish(lookup, analyses.work(document, circuit.compile(document), setup)).steps[0];
				const { ys: [outputs] } = run({ analysis: "dc", inner: { part: "V1", value: "voltage", from: 0.295, to: 0.305, points: 3, scale: "linear" }, outer: null }).curve;
				const { responses } = run({ analysis: "ac", input: "V1", frequency: { from: 1e-5, to: 1e-4, points: 1, scale: "decade" }, outer: null }).result;
				checks.push(near("At 0.3 V and 10 µHz, the output for each volt of the supply, against a sweep's", responses[0].real[0] / ((outputs[2] - outputs[0]) / 0.01), 1, 0.01, "none"));

				const { document: drawn } = example("chip_inverter");
				const compiled = circuit.compile(drawn);
				const setup = Object.assign(analyses.initial("dc", drawn, compiled), { outer: { value: "temperature", from: -40, to: 125, points: 3, scale: "linear" } });
				const outcome = work.finish(lookup, analyses.work(drawn, compiled, setup));
				const told = [];
				for (const { problem, curve } of outcome.steps) {
					let least = Infinity;
					for (const value of curve.ys[0]) least = Number.isFinite(value) ? Math.min(least, value) : NaN;
					told.push(problem || (Number.isFinite(least) ? "whole" : "with gaps"));
				}
				checks.push(same("The example's supply, swept from " + setup.inner.from + " V, at three temperatures", told.join(", "), "whole, whole, whole"));

				const loose = { node_count: 3, elements: [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: 1 } }, { id: "C1", kind: "capacitor", nodes: [1, 2], capacitance: 1e-12 }] };
				checks.push(says("A node on a capacitor alone, with GMIN at 1 fS", new engine_class(loose, { gmin: chip_parts.gmin }).operating_point().message, "not defined by anything connected to it. GMIN is lower here than SPICE's 1 pS"));
				return checks;
			}
		},
		{
			id: "chip_hot",
			group: "Chip transistors",
			title: "Where the heat ends a model",
			about: "BSIM4 lets the top speed of a transistor's carriers fall as it gets warmer, for about half of all sizes to 0 below the 400 °C that a circuit can have here. From there on it has no equations, and ngspice refuses the transistor. An NMOS of 5 µm by 5 µm is there at 203.2 °C: its current up to 203 °C is ngspice's, and at 204 °C the tool names it and both temperatures. Of several the first to end is named. A sweep keeps what it has up to there, of the temperature and, at 210 °C, of the length, and a transistor that gets such a length while it runs stops the run.",
			source: `ngspice-47 with the netlist that the tool writes: .op at the three temperatures; at 204 °C it says "Fatal: Vsat at current temperature = -356.259 is not positive."`,
			run: () => {
				const checks = [];
				const ends = (name, last, now) => name + "'s model ends at " + units.format(last, "celsius") + ", and it is at " + units.format(now, "celsius") + ": the top speed of its carriers there, VSAT - AT (T / TNOM - 1) in BSIM4, is 0 or less.";
				const square = (celsius, length = 5e-6) => {
					const document = held("nmos_sky130", { width: 5e-6, length: length }, [1.8, 1.8, 0, 0]);
					document.settings.temperature = celsius;
					document.probes.push({ id: "P1", kind: "current", part: "M1", terminal: 2 });
					return document;
				};
				const made = (document) => new engine_class(structuredClone(circuit.compile(document).netlist), document.settings.options);
				for (const [celsius, theirs] of [[27, 1.58877117219e-4], [150, 1.03008150835e-4], [203, 2.5997580885e-6]]) checks.push(near("5 µm by 5 µm, fully on, at " + celsius + " °C", solved(square(celsius)).engine.measure("V2").current / -theirs, 1, 1e-6, "none"));
				checks.push(same("At 204 °C", made(square(204)).operating_point().message, ends("M1", 203.2, 204)));
				const both = joined([["nmos_sky130", { width: 5e-6, length: 3.4e-6 }, ['g', 'd', "ground", "ground"]], ["nmos_sky130", { width: 5e-6, length: 5e-6 }, ['g', 'd', "ground", "ground"]], source(1.8, 'g'), source(1.8, 'd')]);
				both.settings.temperature = 210;
				checks.push(same("One of 3.4 µm and one of 5 µm at 210 °C", made(both).operating_point().message, ends("M2", 203.2, 210)));
				const { document: amplifier } = example("chip_offset");
				amplifier.settings.temperature = 378;
				checks.push(same("The example chip_offset at 378 °C", made(amplifier).operating_point().ok, true));
				amplifier.settings.temperature = 379;
				checks.push(same("At 379 °C, where M3 and M4 have ended", made(amplifier).operating_point().message, ends("M3", 378.2, 379)));

				const sweep = (document, inner) => {
					const { problem, curve } = work.finish(lookup, analyses.work(document, circuit.compile(document), { analysis: "dc", inner: Object.assign({ scale: "linear" }, inner), outer: null })).steps[0];
					let whole = 0;
					while (Number.isFinite(curve.ys[0][whole])) whole++;
					return problem + " Before it: " + whole;
				};
				checks.push(same("Swept from 27 °C to 400 °C in steps of 1 °C", sweep(square(27), { value: "temperature", from: 27, to: 400, points: 374 }), ends("M1", 203.2, 204) + " Before it: 177"));
				checks.push(same("Its length at 210 °C from 0.2 µm to 5 µm in steps of 0.2 µm", sweep(square(210, 1e-6), { part: "M1", value: "length", from: 0.2e-6, to: 5e-6, points: 25 }), ends("M1", 208.6, 210) + " Before it: 16"));

				const engine = made(square(210, 0.15e-6));
				checks.push(same("0.15 µm long at 210 °C", engine.operating_point().ok, true));
				engine.start_transient(1e-9);
				checks.push(same("It runs", engine.advance(1e-8).ok, true));
				engine.set_values([{ id: "M1", values: { l: 5e-6 } }]);
				checks.push(same("5 µm long from then on", engine.advance(2e-8).message, ends("M1", 203.2, 210)));
				return checks;
			}
		},
		{
			id: "chip_hard",
			group: "Chip transistors",
			title: "Circuits that are hard to solve at rest",
			about: "Two that were found among 200,000 circuits of random parts, against ngspice to 1 µV. In the first one, four transistors for 5 V at a supply of 0.5 V and −40 °C, all that holds a net are 6e-14 S, less than SPICE's PIVTOL. The second one, seven of them at 3.3 V, takes ngspice's true GMIN stepping, after Newton-Raphson, the other GMIN stepping and that of the sources have failed. And 400 new ones, of one to eight transistors of any size that has a model, their ends on any of up to eight nets, at every corner, from −40 to 125 °C, with a GMIN of 1 pS or 1 fS: each that has no loose net has an operating point, and the currents into every net add up, to a thousandth of them and 1 pA. Where all that holds a net is a leak below ABSTOL, that alone would let any voltage pass: so two such nets are held against ngspice, a drain on nothing else and a PMOS that hangs on its junction, and each voltage of the 400 against what tolerances a thousand times as tight give. And where what holds a net is less than the last digit of what a channel conducts, it still rests where it must: a PMOS 197 µm wide that is on, with nothing else on its drain and source, at the voltage of its body, to which GMIN leaks a ten-trillionth of that.",
			source: "ngspice-47 with SkyWater's kit, commit " + tables.commit.slice(0, 7) + ": .op with RELTOL 1e-6, VNTOL 1e-9 and ABSTOL 1e-18, and with nrd = nrs = 0, for the reason that the test of a cold chip has; the two nets on a leak at its own tolerances, as tight ones lose the first of them in rounding",
			run: () => {
				const checks = [];
				/*
					A circuit of transistors, [device, drain, gate, source, body, W and L in µm, fingers, how many in parallel], and of resistors, [Ω, from, to], between nets, some of which have a voltage. Solved: { result, engine, nets, netlist },
					or null where a net is loose.
				*/
				const at_rest = ({ corner, celsius, volts, transistors, resistors, options }) => {
					const nets = new Map([['0', 0]]);
					const node = (name) => {
						if (!nets.has(name)) nets.set(name, nets.size);
						return nets.get(name);
					};
					const elements = [];
					for (const [name, voltage] of Object.entries(volts)) elements.push({ id: 'V' + name, kind: "source", type: "voltage", nodes: [node(name), 0], waveform: { shape: "dc", value: voltage } });
					for (const [index, [device, drain, gate, end, body, w, l, nf = 1, m = 1]] of transistors.entries()) {
						const width = w * 1e-6;
						const squares = sky130.squares(device, width);
						elements.push(Object.assign({ id: 'M' + (index + 1), kind: "bsim4", nodes: [node(drain), node(gate), node(end), node(body)], device: device, corner: corner, w: width, l: l * 1e-6, nf: nf, m: m, nrd: squares, nrs: squares }, chip_parts.diffusions(width, nf)));
					}
					for (const [index, [resistance, from, to]] of resistors.entries()) elements.push({ id: 'R' + (index + 1), kind: "resistor", nodes: [node(from), node(to)], resistance: resistance });
					const netlist = { node_count: nets.size, temperature: 273.15 + celsius, elements: elements };
					if (topology.check(netlist).errors.length) return null;
					const engine = new engine_class(netlist, options);
					return { result: engine.operating_point(), engine: engine, nets: nets, netlist: netlist };
				};
				const against = (what, drawn, volts, limit = 1e-6) => {
					const { result, engine, nets } = at_rest(drawn);
					for (const [net, voltage] of Object.entries(volts)) checks.push(near(what + ", net " + net, result.ok ? engine.voltage(nets.get(net)) : NaN, voltage, limit, "volt"));
				};
				against("Four at 0.5 V", {
					corner: "ss", celsius: -40, options: { reltol: 1e-6 }, volts: { v: 0.5 }, resistors: [[6975000, 'b', 'a']],
					transistors: [["nfet_g5v0d10v5", 'v', 'd', 'a', '0', 16.75, 0.5955, 2], ["pfet_g5v0d10v5", 'c', 'a', 'b', 'b', 16.99, 0.5767, 1, 2], ["nfet_g5v0d10v5", 'd', 'b', 'd', '0', 1.583, 0.9818], ["nfet_05v0_nvt", 'b', 'a', 'v', '0', 8.284, 1.324, 1, 4]]
				}, { a: 0.4947946676, b: 0.4947981188, c: 0.4947981188, d: 0 });
				against("Seven at 3.3 V", {
					corner: "ss", celsius: -40, options: { reltol: 1e-6 }, volts: { v: 3.3, x: 0, y: 3.108817147929221 }, resistors: [[359300, 'c', 'v']],
					transistors: [
						["pfet_g5v0d10v5", 'c', 'c', 'a', 'v', 3.041, 0.775, 1, 4], ["nfet_g5v0d10v5", 'y', 'a', 'd', '0', 25.64, 0.682, 1, 2], ["nfet_03v3_nvt", 'b', '0', 'a', '0', 1.703, 0.5101, 1, 4], ["nfet_03v3_nvt", 'd', 'a', 'b', '0', 14.7, 0.728],
						["nfet_g5v0d10v5", 'b', 'b', 'b', '0', 0.4997, 0.8673, 1, 2], ["nfet_g5v0d10v5", 'x', 'x', 'd', '0', 12.66, 0.9542, 4], ["nfet_03v3_nvt", 'v', 'd', 'v', '0', 25.46, 0.6524, 1, 2]
					]
				}, { a: 1.649999827, b: 0.9978827048, c: 3.3, d: 0.9978827085 });
				against("Off, its drain on nothing else", { corner: "tt", celsius: -40, options: { gmin: 1e-15 }, volts: { v: 0.9 }, resistors: [], transistors: [["nfet_01v8_lvt", 'a', '0', 'v', '0', 12.9, 2.203, 1, 2]] }, { a: 0.09762385 }, 1e-4);
				against("A PMOS on its junction alone", { corner: "ss", celsius: 85, options: {}, volts: { v: 3.3 }, resistors: [], transistors: [["pfet_g5v0d10v5", 'a', 'a', '0', 'v', 10.98, 0.7801]] }, { a: 3.257242 }, 1e-4);
				const wide = { celsius: -40, options: { gmin: 1e-15, reltol: 1e-6, vntol: 1e-9, abstol: 1e-18 }, resistors: [] };
				against("A wide PMOS that is on, both ends on one net", Object.assign({ corner: "ss", volts: { v: 1.98 }, transistors: [["pfet_01v8_lvt", 'a', '0', 'a', 'v', 197.3, 0.5983, 4]] }, wide), { a: 1.98 });
				against("Its ends on two", Object.assign({ corner: "tt", volts: { v: 5, x: 0.9 }, transistors: [["pfet_g5v0d10v5", 'a', 'x', 'b', 'v', 197.3, 0.5983]] }, wide), { a: 5, b: 5 });

				const next = tolerances.generator([1, 2, 3, 4]);
				const random = () => next() / 2 ** 32;
				const pick = (list) => list[Math.floor(random() * list.length)];
				const spread = (low, high) => low * (high / low) ** random();
				const families = [[1.8, ["nfet_01v8", "nfet_01v8_lvt", "pfet_01v8", "pfet_01v8_lvt", "pfet_01v8_hvt"]], [3.3, ["nfet_03v3_nvt", "nfet_g5v0d10v5", "pfet_g5v0d10v5"]], [5, ["nfet_05v0_nvt", "nfet_g5v0d10v5", "pfet_g5v0d10v5"]]];
				const make = () => {
					const [supply, kinds] = pick(families);
					const inner = ['a', 'b', 'c', 'd', 'e'].slice(0, 1 + Math.floor(random() * 5));
					const nets = ['v', '0', 'x', ...inner, ...inner];
					const drawn = { corner: pick(["tt", "ff", "ss", "sf", "fs"]), celsius: pick([-40, 27, 125]), options: { gmin: pick([1e-12, 1e-15]) }, volts: { v: supply * pick([1, 1, 0.5, 0.1]), x: supply * random() }, transistors: [], resistors: [] };
					for (let left = 1 + Math.floor(random() * 8); left > 0; left--) {
						const device = pick(kinds);
						const { shortest, longest, narrowest, widest } = sky130.sizes(device);
						let [w, l] = [0, 0];
						do [w, l] = [spread(narrowest, min(widest, 40e-6)), spread(shortest, longest)];
						while (sky130.problem(device, w, l));
						const end = pick(nets);
						drawn.transistors.push([device, pick(nets), pick(nets), end, random() < 0.8 ? (sky130.channel(device) === "NMOS" ? '0' : 'v') : end, w * 1e6, l * 1e6]);
					}
					for (const net of inner)
						if (random() < 0.4) drawn.resistors.push([spread(1e3, 1e9), net, pick(nets)]);
					return drawn;
				};
				let [whole, solved_ones] = [0, 0];
				let [off, moved] = [0, 0];
				for (let turn = 0; turn < 400; turn++) {
					const drawn = make();
					const found = at_rest(drawn);
					if (found === null) continue;
					whole++;
					if (!found.result.ok) continue;
					solved_ones++;
					const [sums, sizes] = [new Float64Array(found.netlist.node_count), new Float64Array(found.netlist.node_count)];
					for (const { id, kind, nodes } of found.netlist.elements) {
						const { current, currents } = found.engine.measure(id);
						for (const [index, one] of (kind === "bsim4" ? currents : [current, -current]).entries()) {
							sums[nodes[index]] += one;
							sizes[nodes[index]] += abs(one);
						}
					}
					for (let net = 1; net < sums.length; net++) off = max(off, abs(sums[net]) / (1e-3 * sizes[net] + 1e-12));
					const { result, engine } = at_rest(Object.assign(drawn, { options: { gmin: drawn.options.gmin, reltol: 1e-6, vntol: 1e-9, abstol: 1e-15 } }));
					for (let net = 1; net < sums.length; net++) moved = max(moved, result.ok ? abs(found.engine.voltage(net) - engine.voltage(net)) : Infinity);
				}
				checks.push(check("Random circuits without a loose net", whole > 200, whole, "more than 200"), same("Solved of them", solved_ones, whole));
				checks.push(near("The most that the currents into a net are off, of what is allowed", off, 0, 1, "none"), near("The most that a net's voltage is off from that of tighter tolerances", moved, 0, 5e-3, "volt"));
				return checks;
			}
		},
		{
			id: "chip_standstill",
			group: "Chip transistors",
			title: "Moments from which the equations have no way on",
			about: "The body of an inverter's PMOS is on its output in place of the supply, so the output cannot fall: the junction between body and source conducts. In the input's falling edge the channel conducts too, and there BSIM4 has the charge of the body fall while its voltage rises, a negative capacitance: a run would go on in steps of 1e-21 s. It goes over that moment in one step of 1 ps in place of that, says so at the part, and comes to where ngspice's comes to, which takes steps of that length there at its own tolerances. With the body on the supply there is no such moment, nor with both bodies on the other one's rail, where the junctions conduct all the time. A transistor of 100 µm by 22 µm whose gate rises by 5 V in 200 or 50 ps, far faster than it can follow, lifts the middle of its own body, by the body's resistances, to such a moment: it takes a longer step, past the end of the edge where it must. Over a pulse of 10 ps between two edges no step may go: there the run ends, with the reason.",
			source: "ngspice-47 with SkyWater's kit, commit " + tables.commit.slice(0, 7) + ", .tran 1p 3n 0 20p with GMIN 1e-12 at 27 °C, at its own tolerances: V(Y) at its own time points. With RELTOL 1e-4 and CHGTOL 1e-15 it ends with “Timestep too small” at 1.0214 ns, and with tighter ones at 1.019 to 1.021 ns",
			run: () => {
				const checks = [];
				const damage = lookup("Damage");
				const pulse = (edge, width = 0.78e-9) => ["pulse_voltage", { low: 0, high: 5, delay: 0.2e-9, rise: edge, fall: edge, width: width, period: 1e-6 }, ['a', "ground"]];
				const inverter = (nmos_body, pmos_body) => joined([
					["nmos_sky130", { device: "nfet_05v0_nvt", width: 5e-6, length: 0.9e-6 }, ['a', 'y', "ground", nmos_body]],
					["pmos_sky130", { device: "pfet_g5v0d10v5", width: 7.5e-6, length: 0.5e-6 }, ['a', 'y', 'v', pmos_body]],
					source(5, 'v'), pulse(2e-11)
				]);
				// How a run ends, what its parts say of such moments, all that the page tells of the parts that left their models, and the first one's drain over time.
				const ran = (document) => {
					const { message, passed, compiled, rows } = simulate(document, [parts.terminals(document.parts[0])[1]], [{ run: 2e-9 }], 2e-11);
					const said = [];
					for (const { part, index, value } of passed) {
						const limit = parts.limits(compiled.whole.simulated.get(part))[index];
						if (limit.unit === "second") said.push(part + ": " + parts.damage_text(limit, value));
					}
					damage.clear();
					damage.take(compiled, passed, true);
					const told = {};
					for (const id of damage.left()) told[id] = damage.left_text(id);
					damage.clear();
					return { ends: message.failure ? message.failure.message : message.now >= 2e-9 ? "runs through" : "stops at " + message.now, said: said.join(' '), told: told, rows: rows };
				};
				const { ends, said, told, rows } = ran(inverter("ground", 'y'));
				checks.push(same("The PMOS's body on the output", ends, "runs through"));
				checks.push(same("What the PMOS says", said, "M2: The equations of its model, BSIM4, had no way on: at the voltages it came to, the charge of its body falls while the voltage of the body rises. The run goes over such a moment in one longer step, here of 1 ps, and what is shown around it is an approximation."));
				checks.push(says("What the page tells of it first", told.M2, "Its body was "), says("And beside that", told.M2, "here of 1 ps, and what is shown around it is an approximation. That was at t = 1.02"), check("The first way in which it left its model alone", told.M2.split("That was at t = ").length === 3, told.M2.split("That was at t = ").length - 1 + " times", "2, with the step"));
				const output = (time) => {
					let after = 1;
					while (rows[after][0] < time) after++;
					const [[from, first], [to, last]] = [rows[after - 1], rows[after]];
					return first + (last - first) * (time - from) / (to - from);
				};
				for (const [time, volts, limit] of [[0.9e-9, 3.7105, 1e-3], [1.02520576e-9, 4.50335, 0.05], [1.03071844e-9, 4.76452, 0.05], [1.04791988e-9, 4.98805, 0.05], [1.10791988e-9, 4.9994, 1e-3]]) checks.push(near("Its output at " + (time * 1e9).toFixed(3) + " ns against ngspice", output(time), volts, limit, "volt"));

				const [right, crossed] = [ran(inverter("ground", 'v')), ran(inverter('v', "ground"))];
				checks.push(same("On the supply", right.ends + right.said, "runs through"), same("Both bodies on the other one's rail", crossed.ends + crossed.said, "runs through"));
				const large = (...given) => joined([["nmos_sky130", { device: "nfet_05v0_nvt", width: 1e-4, length: 2.2e-5 }, ['a', "ground", 's', "ground"]], ["resistor", { resistance: 1e5 }, ['s', "ground"]], pulse(...given)]);
				for (const edge of [2e-10, 5e-11]) {
					const { ends, said } = ran(large(edge));
					checks.push(same("A large transistor, an edge of " + edge * 1e12 + " ps", ends, "runs through"), says("What it says", said, "The run goes over such a moment in one longer step, here of "));
				}
				const { ends: short } = ran(large(2e-11, 1e-11));
				checks.push(says("A pulse of 10 ps at it", short, "The run finds no way on at t = 20"), says("Whose body it is", short, "Under the channel of M1 its body is 7"), says("And why", short, "there BSIM4 has the body's charge fall while its voltage rises"));
				return checks;
			}
		},
		{
			id: "chip_corners",
			group: "Chip transistors",
			title: "The process corner",
			about: "It is one of the circuit's settings, and all of its chip transistors have it, those in blocks and in pasted netlists too. A file has it only where it is not typical, and takes its two letters or its words. Fast transistors carry more than typical ones, and slow ones less; at sf the NMOS are the fast ones and the PMOS the slow ones, at fs the other way round.",
			run: () => {
				const checks = [];
				const document = held("nmos_sky130", {}, [1.8, 1.8, 0, 0]);
				document.settings.corner = "ss";
				checks.push(same("Saved and opened", circuit.read(JSON.parse(circuit.file("Corner", document))).document.settings.corner, "ss"));
				const opened = (corner) => {
					const { document: found, notes } = circuit.read({ format: circuit.format, version: circuit.version, parts: [], settings: { corner: corner } });
					return found.settings.corner + (notes.length ? ", " + notes.join(' ') : '');
				};
				checks.push(same("“FF”", opened("FF"), "ff"), same("“NMOS slow, PMOS fast”", opened("NMOS slow, PMOS fast"), "fs"), same("“tt”, as without one", opened("tt"), "undefined"), says("“fast”", opened("fast"), "undefined, "));

				const current = (type, corner) => {
					const way = type === "nmos_sky130" ? 1 : -1;
					const made = held(type, {}, [way * 1.8, way * 1.8, 0, 0]);
					if (corner !== "tt") made.settings.corner = corner;
					return way * solved(made).engine.measure("M1").current * 1e6;
				};
				const order = (type, corners) => {
					const list = [];
					for (const corner of corners) list.push(current(type, corner));
					let rises = true;
					for (let place = 1; place < list.length; place++) rises = rises && list[place] > list[place - 1];
					const texts = [];
					for (const [place, corner] of corners.entries()) texts.push(corner + ' ' + list[place].toFixed(1));
					checks.push(check(type + ", its current in µA", rises, texts.join(", "), "rises"));
				};
				order("nmos_sky130", ["ss", "fs", "tt", "sf", "ff"]);
				order("pmos_sky130", ["ss", "tt", "ff"]);
				order("pmos_sky130", ["sf", "tt", "fs"]);

				// Inside blocks and pasted netlists.
				const { document: ring } = example("chip_ring");
				ring.settings.corner = "sf";
				blocks.bind(ring.blocks);
				const found = new Set();
				for (const { kind, corner } of circuit.compile(ring).netlist.elements)
					if (kind === "bsim4") found.add(corner);
				checks.push(same("In the gates of the ring", [...found].join(' '), "sf"));
				const lab = new lab_class("Test", circuit.empty());
				lab.settings({ corner: "ff" });
				checks.push(same("Set by a script", lab.project.settings.corner, "ff"));
				let refused = "taken";
				try {
					lab.settings({ corner: "fast" });
				}
				catch (error) {
					refused = error.message;
				}
				checks.push(says("One that is none, by a script", refused, "corner tt, ff, ss, sf or fs"));
				return checks;
			}
		},
		{
			id: "chip_mismatch",
			group: "Chip transistors",
			title: "No two transistors on a chip are alike",
			about: "One standard deviation of a threshold, from the number that the kit has for each of the nine kinds, by the formula in its file for that kind: over the root of the gate's area, that of all which are in parallel, and for two kinds times what the size makes of it. ngspice drew 1,500 of each with the kit's library tt_mm: those spread as far, within three times what 1,500 draws leave open. Set by hand it moves the threshold that the part reads by as much, and its caption, its words, a file and a text for AI have it. The runs with tolerances draw it for each transistor, those in a block too: of 4,000 the mean is what it was, and the spread what the kit says, whatever the resistors around it do. The transistors of a SPICE netlist keep theirs, and the setup says so.",
			source: "combined_models/continuous of SkyWater's kit, commit " + tables.commit.slice(0, 7) + ": the line DELVTO of each models_fet/sky130_fd_pr__….spice, and the numbers sw_mm_vth0_sky130_fd_pr__… of parameters_fet_tt_mm",
			run: () => {
				const checks = [];
				// The kit's number for each, in V·µm, what its size makes of it, and what ngspice drew, in mV.
				const grown = (w, l) => (0.008 * 8 / l + 0.992) * (0.035 * 7 / w + 0.965) * (0.001 * 56 / (w * l) + 0.999);
				for (const [device, w, l, number, times, drawn] of [
					["nfet_01v8", 0.65, 0.15, 0.003356, grown(0.65, 0.15), 32.13], ["nfet_01v8", 5, 1, 0.003356, grown(5, 1), 1.60], ["nfet_01v8_lvt", 1, 0.15, 0.005456, 1, 14.32], ["nfet_03v3_nvt", 1, 0.5, 0.006, 1.37 * (0.026 * 10 + 0.974), 14.21], ["nfet_05v0_nvt", 1, 0.9, 0.006, 1, 6.29],
					["nfet_g5v0d10v5", 1, 0.5, 0.0082, 1, 11.72], ["pfet_01v8", 1, 0.15, 0.005856, 1, 15.22], ["pfet_01v8_hvt", 1, 0.15, 0.0055, 1, 14.16], ["pfet_01v8_lvt", 1, 0.35, 0.01089, 1, 18.13], ["pfet_g5v0d10v5", 1, 0.5, 0.012, 1, 16.63]
				]) {
					const found = sky130.deviation(device, w * 1e-6, l * 1e-6);
					checks.push(near(device + ' ' + w + " / " + l + " µm", found, number / sqrt(w * l) * times, 1e-15, "volt"), near("Against 1,500 that ngspice drew", drawn * 1e-3 / found, 1, 3 / sqrt(2 * 1499), "none"));
				}
				checks.push(near("Four times the gate, half of it", sky130.deviation("pfet_01v8", 2e-6, 0.3e-6) / sky130.deviation("pfet_01v8", 1e-6, 0.15e-6), 0.5, 1e-12, "none"), near("Four in parallel, half of it too", sky130.deviation("pfet_01v8", 1e-6, 0.15e-6, 4) / sky130.deviation("pfet_01v8", 1e-6, 0.15e-6), 0.5, 1e-12, "none"));

				// Off, so that no current leaves a voltage across the resistances of its ends.
				const threshold = (type, values) => solved(held(type, values, [0, type === "nmos_sky130" ? 1.8 : -1.8, 0, 0])).engine.measure("M1").channel.threshold;
				for (const type of ["nmos_sky130", "pmos_sky130"]) checks.push(near(type + ", threshold off by +20 mV: how much further it is", threshold(type, { offset: 0.02 }) - threshold(type, {}), 0.02, 1e-7, "volt"));
				const caption = (values) => {
					let text = '';
					for (const piece of parts.types.nmos_sky130.caption_parts({ type: "nmos_sky130", values: values_of("nmos_sky130", values) })) text += piece.text;
					return text;
				};
				const words = (values) => parts.types.nmos_sky130.said({ type: "nmos_sky130", values: values_of("nmos_sky130", values) });
				checks.push(same("Its caption with +20 mV", caption({ offset: 0.02 }), "1 µm / 150 nm, threshold +20 mV"), same("With −5 mV", caption({ offset: -0.005 }), "1 µm / 150 nm, threshold -5 mV"), same("In words", words({ offset: -0.005 }), "1 µm wide and 150 nm long, threshold off by -5 mV"), same("With none", caption({}), "1 µm / 150 nm"));
				const { document: opened } = circuit.read({ format: circuit.format, version: circuit.version, parts: [{ id: "M1", type: "nmos_sky130", x: 0, y: 0, values: { delvto: "12 mV" } }] });
				checks.push(same("A file's DELVTO of 12 mV", opened.parts[0].values.offset, 0.012), same("Saved and opened", circuit.read(JSON.parse(circuit.file("Offset", opened))).document.parts[0].values.offset, 0.012));

				// A resistor, a transistor and a gate of the library, whose values 4,000 runs draw.
				const project = circuit.empty();
				blocks.bind(project.blocks);
				const inverter = blocks.import(project, "library:chip_inverter");
				blocks.bind(project.blocks);
				const document = joined([source(1.8, 'g'), ["resistor", { resistance: 1000, tolerance: 5 }, ['g', 'd']], ["nmos_sky130", { width: 5e-6, length: 0.5e-6, offset: 0.01 }, ['g', 'd', "ground", "ground"]], [inverter, {}, ['d', 'y', 'g', "ground"]]]);
				document.blocks = project.blocks;
				const compiled = circuit.compile(document);
				const list = tolerances.parts(compiled);
				const named = [];
				for (const { part, key } of list) named.push(part + ' ' + key);
				checks.push(same("What the runs draw", named.join(", "), "R1 resistance, M1 offset, X1.M1 offset, X1.M2 offset"));
				for (const spread of ["uniform", "ends"]) {
					const runs = [[], [], [], []];
					for (let run = 1; run <= 4000; run++)
						for (const [index, { value }] of tolerances.changes(list, { seed: 3, spread: spread }, run).entries()) runs[index].push(value);
					for (const [index, own, deviation] of [[1, 0.01, sky130.deviation("nfet_01v8", 5e-6, 0.5e-6)], [2, 0, sky130.deviation("pfet_01v8_hvt", 1e-6, 0.15e-6)]]) {
						const found = tolerances.histogram(runs[index]);
						checks.push(near(named[index] + ", 4,000 runs, resistors " + spread + ": their mean", found.mean, own, 3 * deviation / sqrt(4000), "volt"), near("Their standard deviation", found.deviation / deviation, 1, 3 / sqrt(8000), "none"));
					}
				}

				// What the setup says.
				const note = (document) => {
					blocks.bind(document.blocks);
					for (const { key, text } of analyses.fields(document, circuit.compile(document), { inner: { part: "V1", value: "voltage", from: 0, to: 1, points: 3, scale: "linear" }, outer: { tolerances: true, runs: 10, seed: 1, spread: "uniform" }, show: null }))
						if (key === "outer.parts") return text;
					return "no note";
				};
				checks.push(same("The setup", note(document), "R1 ±5\u202f%. A part's tolerance is in its panel. Thresholds, one standard deviation each: M1 2.46 mV, X1.M1 14.2 mV, X1.M2 32.2 mV. They lie on a bell curve whatever is picked below, as SkyWater's kit has it."));
				const text = ".subckt N D G S B\nX1 D G S B sky130_fd_pr__nfet_01v8 w=1 l=0.15\n.ends";
				const pasted = joined([[subcircuits.type, subcircuits.values(text, subcircuits.offers(text).offers[0], []).values, ['d', 'g', "ground", "ground"]], source(1.8, 'g'), source(1.8, 'd')]);
				checks.push(same("With a transistor in a SPICE netlist", note(pasted), "No part has a tolerance: a resistor's, a capacitor's or an inductor's is in its panel. The transistors in a SPICE netlist keep their thresholds."));
				return checks;
			}
		},
		{
			id: "chip_conditions",
			group: "Chip transistors",
			title: "What a gate of chip transistors is measured with",
			about: "At the supply that its transistors are made for, the lowest where they differ, found in blocks inside it and in its pasted netlists too; with edges of 50 ps, 10 fF and a GMIN of 1 fS, as some leak less than the usual 1 pS takes. A gate of transistors that one can buy keeps its own supply, 6 ns and 50 pF. The circuit's corner and temperature come along: a hot, slow chip's inverter is slower than a cold, fast one's. It has no timing tables, and says why.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				blocks.bind(project.blocks);
				const conditions = (type) => {
					const block = blocks.is({ type: type }) ? blocks.of(project, { type: type }) : blocks.library(type);
					const { supply, slope, load, gmin } = gates.conditions_of(project.blocks, block);
					return [supply + " V", slope * 1e12 + " ps", load * 1e15 + " fF", gmin + " S"].join(", ");
				};
				const chip = "50 ps, 10 fF, 1e-15 S";
				checks.push(same("SkyWater's NAND gate", conditions("library:chip_nand"), "1.8 V, " + chip), same("The NAND gate of BS170 and BS250", conditions("library:cmos_nand"), "5 V, 6000 ps, 50000 fF, Infinity S"));
				const ends = [['A', "input"], ['Y', "output"], ["VDD", "power"], ["GND", "ground"]];
				const five = { nmos: { device: "nfet_g5v0d10v5", length: 0.5e-6 }, pmos: { device: "pfet_g5v0d10v5", length: 0.5e-6 } };
				const slow = define(project, "B1", "5 V inverter", ends, [["nmos_sky130", ['A', 'Y', "GND", "GND"], five.nmos], ["pmos_sky130", ['A', 'Y', "VDD", "VDD"], five.pmos]]);
				checks.push(same("An inverter of the 5 V kinds", conditions(slow), "5 V, " + chip));
				const mixed = define(project, "B2", "Two inverters", ends, [["block:B1", ['A', 'N', "VDD", "GND"]], ["nmos_sky130", ['N', 'Y', "GND", "GND"]], ["pmos_sky130", ['N', 'Y', "VDD", "VDD"], { device: "pfet_01v8_hvt" }]]);
				checks.push(same("With one of 1.8 V behind it", conditions(mixed), "1.8 V, " + chip));
				const text = ".subckt INV A Y VDD GND\nX1 Y A GND GND sky130_fd_pr__nfet_g5v0d10v5 w=1 l=0.5\nX2 Y A VDD VDD sky130_fd_pr__pfet_g5v0d10v5 w=2 l=0.5\n.ends";
				const [offer] = subcircuits.offers(text).offers;
				const pasted = define(project, "B3", "A pasted inverter", ends, [[subcircuits.type, ['A', 'Y', "VDD", "GND"], subcircuits.values(text, offer, []).values]]);
				checks.push(same("A pasted netlist of the 5 V kinds", conditions(pasted), "5 V, " + chip));

				const delay = (changes) => {
					const own = circuit.empty();
					Object.assign(own.settings, changes);
					const type = blocks.import(own, "library:chip_inverter");
					blocks.bind(own.blocks);
					const block = blocks.of(own, { type: type });
					const { plan } = gates.plan(own, { type: type }, gates.setup(own.blocks, block));
					return lookup("GateTest").measure(plan).levels.t_phl * 1e12;
				};
				const [cold, usual, hot] = [delay({ corner: "ff", temperature: -40 }), delay({}), delay({ corner: "ss", temperature: 125 })];
				checks.push(check("Its delay at −40 °C and fast, as it is, at 125 °C and slow", cold < usual && usual < hot, cold.toFixed(1) + ", " + usual.toFixed(1) + ", " + hot.toFixed(1) + " ps", "rises"));
				checks.push(same("Its timing tables", gates.characterize(circuit.empty(), "library:chip_inverter", 1.8).next().value.problem, chip_parts.untimed));
				return checks;
			}
		},
		{
			id: "chip_pasted",
			group: "Chip transistors",
			title: "Netlists that others write for SkyWater's kit",
			about: "SkyWater's own inverter, as its library of standard cells has it, and one drawn in xschem, a test bench with the inverter as a symbol, with its formulas, its .lib line, its control lines and its .GLOBAL lines for the ground and the supply: each becomes the transistors of this tool, at the circuit's corner, and inverts. So does one as Magic makes it of a layout, whose sizes are in the unit that its .option scale gives. A transistor with a complete BSIM4 model of its own runs too, here one that this tool wrote. What the tool does not have is refused with its reason: the kit's other parts, a finger too narrow, sizes in meters where the kit takes micrometers, stress, and another version of BSIM4.",
			source: "sky130_fd_sc_hd__inv_1.spice of https://github.com/google/skywater-pdk-libs-sky130_fd_sc_hd, commit ac7fb61, and a netlist of xschem's with the symbols of xschem_sky130, commit 2bfd7d6",
			run: () => {
				const checks = [];
				const cell = ".subckt sky130_fd_sc_hd__inv_1 A VGND VNB VPB VPWR Y\nX0 VGND A Y VNB sky130_fd_pr__nfet_01v8 w=650000u l=150000u\nX1 VPWR A Y VPB sky130_fd_pr__pfet_01v8_hvt w=1e+06u l=150000u\n.ends";
				const areas = (given) => " ad='int((nf+1)/2) * W/nf * 0.29' as='int((nf+2)/2) * W/nf * 0.29' pd='2*int((nf+1)/2) * (W/nf + 0.29)'\n+ ps='2*int((nf+2)/2) * (W/nf + 0.29)' nrd='0.29 / W' nrs='0.29 / W' sa=0 sb=0 sd=0 mult=1 m=1" + given;
				const drawn = "** sch_path: /home/someone/bench.sch\n**.subckt bench OUT IN\n*.opin OUT\n*.ipin IN\nx1 IN OUT inv\nV1 VDD GND 1.8\n.save i(v1)\n**** begin user architecture code\n\n.lib /usr/local/share/pdk/sky130A/libs.tech/combined/sky130.lib.spice tt\n.control\nsave all\ntran 1p 4n\n.endc\n\n**** end user architecture code\n**.ends\n\n* expanding   symbol:  inv.sym # of pins=2\n** sym_path: /home/someone/inv.sym\n** sch_path: /home/someone/inv.sch\n.subckt inv A Y\n*.ipin A\n*.opin Y\nXM1 Y A GND GND sky130_fd_pr__nfet_01v8 L=0.15 W=1 nf=1" + areas('\n') + "XM2 Y A VDD VDD sky130_fd_pr__pfet_01v8 L=0.15 W=2 nf=2" + areas('\n') + ".ends\n\n.GLOBAL GND\n.GLOBAL VDD\n.end";
				// What a text offers first, or its whole circuit where its pins are given, as a part's values, or why there is none.
				const taken = (text, ends = null) => {
					const { offers } = subcircuits.offers(text);
					let chosen = offers[0];
					for (const offer of offers)
						if (ends && offer.kind === "circuit") chosen = offer;
					return subcircuits.values(text, chosen, ends || []);
				};
				const placed = (values, nets, input, more = []) => {
					const document = joined([[subcircuits.type, values, nets], source(input, 'A')].concat(more));
					document.settings.corner = "ff";
					return solved(document);
				};
				const output = (run) => {
					for (const part of run.compiled.whole.project.parts)
						if (part.type === "net_label" && part.name === 'Y') return run.engine.voltage(circuit.probe_node(run.compiled, part.x, part.y));
					return NaN;
				};
				const listed = ({ compiled }) => {
					const texts = [];
					for (const { kind, device, corner, w, l, nf } of compiled.netlist.elements)
						if (kind === "bsim4") texts.push(device + ' ' + corner + ' ' + (w * 1e6).toFixed(2) + '/' + (l * 1e6).toFixed(2) + (nf > 1 ? " NF " + nf : ''));
					return texts.join(", ");
				};
				const own = taken(cell).values;
				const [low, high] = [placed(own, ['A', "ground", "ground", 'V', 'V', 'Y'], 0, [source(1.8, 'V')]), placed(own, ['A', "ground", "ground", 'V', 'V', 'Y'], 1.8, [source(1.8, 'V')])];
				checks.push(same("SkyWater's inv_1 becomes", listed(low), "nfet_01v8 ff 0.65/0.15, pfet_01v8_hvt ff 1.00/0.15"), near("Its output, its input at 0 V", output(low), 1.8, 1e-6, "volt"), near("At 1.8 V", output(high), 0, 1e-6, "volt"));
				checks.push(says("It says whose transistors those are", subcircuits.told(own).lines.join(' '), "Its transistors are those of SkyWater's kit SKY130, which this tool has. Their process corner is the circuit's, in its settings."));
				const made = taken(drawn, ["OUT", "IN"]).values;
				const inverted = placed(made, ['Y', 'A'], 0);
				checks.push(same("xschem's inverter becomes", listed(inverted), "nfet_01v8 ff 1.00/0.15, pfet_01v8 ff 2.00/0.15 NF 2"), near("Its output, its input at 0 V", output(inverted), 1.8, 1e-6, "volt"), near("At 1.8 V, where the PMOS leaks", output(placed(made, ['Y', 'A'], 1.8)), 0, 1e-5, "volt"));
				const own_supply = subcircuits.offers(drawn).offers[0];
				checks.push(says("Its inverter alone, whose supply is a net of all subcircuits", subcircuits.values(drawn, own_supply, []).problem, "The net VDD is one that all subcircuits of the file have in common (.global), and a subcircuit that is taken alone has nothing to join it to: give it a pin for VDD."));

				// As Magic writes a layout's netlist where it is not told otherwise: its sizes in units of 10 nm, and an .option says so.
				const layout = (options, nmos, pmos) => "* NGSPICE file created from inv.ext - technology: sky130A\n\n" + options + ".subckt inv A Y VGND VPWR\nX0 Y A VGND VGND sky130_fd_pr__nfet_01v8 " + nmos + "\nX1 Y A VPWR VPWR sky130_fd_pr__pfet_01v8_hvt " + pmos + "\n.ends";
				const extracted = taken(layout(".option scale=10n\n\n", "ad=1690 pd=182 as=1690 ps=182 w=65 l=15", "ad=2600 pd=252 as=2600 ps=252 w=100 l=15")).values;
				const switched = placed(extracted, ['A', 'Y', "ground", 'V'], 0, [source(1.8, 'V')]);
				const drains = [];
				for (const { kind, ad, pd } of switched.compiled.netlist.elements)
					if (kind === "bsim4") drains.push((ad * 1e12).toFixed(3) + " µm², " + (pd * 1e6).toFixed(2) + " µm");
				checks.push(same("Magic's inverter, in units of 10 nm, becomes", listed(switched), "nfet_01v8 ff 0.65/0.15, pfet_01v8_hvt ff 1.00/0.15"), same("Its drains, area and perimeter", drains.join("; "), "0.169 µm², 1.82 µm; 0.260 µm², 2.52 µm"));
				checks.push(says("It says so", subcircuits.told(extracted).lines.join(' '), "The sizes of its MOSFETs are in units of 10 nm, as its .option scale says."));
				const second = taken(layout(".lib /usr/local/share/pdk/sky130A/libs.tech/ngspice/sky130.lib.spice tt\n.option scale=10n\n\n", "w=65 l=15", "w=100 l=15")).values;
				checks.push(says("Behind the line that brings the kit", subcircuits.told(second).lines.join(' '), "The sizes of its MOSFETs are in units of 1 µm, and not of 10 nm: the first .option scale counts, as in ngspice, and SkyWater's kit has one of 1 µm."));
				const level_1 = taken(".option reltol=1e-4 scale=1u\n.model N NMOS(VTO=0.5 KP=100u TOX=10n)\n.subckt one D G S\nM1 D G S S N W=10 L=2\n.ends").values;
				for (const { kind, model } of circuit.compile(joined([[subcircuits.type, level_1, ['d', 'g', "ground"]], source(1.8, 'g'), source(1.8, 'd')])).netlist.elements)
					if (kind === "mosfet") checks.push(near("The width of a MOSFET of level 1 in a text with .option scale=1u", model.w, 10e-6, 1e-15, "meter"), near("Its length", model.l, 2e-6, 1e-15, "meter"));

				// A transistor of this tool as its export writes it, its .model with all of its numbers, against the part.
				const document = held("nmos_sky130", { width: 2e-6 }, [1.8, 1.8, 0, 0]);
				const written = lookup("Netlist").write(document, { title: "One transistor", setup: "op" }).text;
				const [model] = /\.model nfet_01v8_tt[^\n]*\n(?:\+[^\n]*\n)*/i.exec(written);
				const [line] = /^M[^\n]*(?:\n\+[^\n]*)*/im.exec(written.slice(written.indexOf("\nM") + 1));
				const [, , , , , name, ...sizes] = line.replace(/\n\+/g, ' ').split(/\s+/);
				const again = taken(".subckt N D G S B\nM1 D G S B " + name + ' ' + sizes.join(' ') + '\n' + model + ".ends").values;
				const pasted = solved(joined([[subcircuits.type, again, ['d', 'g', "ground", "ground"]], source(1.8, 'g'), source(1.8, 'd')]));
				checks.push(near("A transistor with a BSIM4 model of its own, against the part that it was", pasted.engine.measure("V2").current / solved(document).engine.measure("V2").current, 1, 1e-9, "none"));

				const refuses = (label, text, words) => checks.push(says(label, taken(text).problem, words));
				const one = (rest) => ".subckt N D G S B\nX1 D G S B " + rest + "\n.ends";
				refuses("A resistor of the kit", ".subckt R A B\nX1 A B 0 sky130_fd_pr__res_high_po_0p35 L=1 mult=1\n.ends", "is of SkyWater's kit, SKY130, of which this tool has nfet_01v8,");
				refuses("A finger of 0.36 µm", one("sky130_fd_pr__nfet_01v8 w=360000u l=150000u"), "Each finger is 360 nm wide");
				refuses("Sizes in meters", one("sky130_fd_pr__nfet_01v8 w=0.65u l=0.15u"), "X1's sizes are in µm in SkyWater's kit: W=0.65 L=0.15, or W=650000u L=150000u, not W=0.65u.");
				refuses("Stress", one("sky130_fd_pr__nfet_01v8 w=0.65 l=0.15 sa=0.2 sb=0.2"), "X1's SA, how far the diffusion goes on, stresses its channel, which this tool does not model: only SA=0 is read.");
				refuses("BSIM4.0", ".model own nmos level=54 version=4.0 vth0=0.4 toxe=2n\n.subckt N D G S B\nM1 D G S B own w=1u l=0.1u ad=1p as=1p pd=4u ps=4u nrd=0 nrs=0\n.ends", "The model own sets VERSION to 4, and this tool computes BSIM4 only with 4.5.");
				return checks;
			}
		},
		{
			id: "chip_offset",
			group: "Chip transistors",
			title: "The amplifier whose offset the runs spread, against its words",
			about: "What its words and its notes say is what its sweep gives: how far OUT is from IN as drawn, the least, the most and the standard deviation of 200 runs, and that with gates twice as wide and twice as long. And 1,000 runs spread as far as they should: OUT moves with each of the four thresholds by so many mV for each mV, and four spreads that do not know of each other add up as the root of their squares. 1,400 such amplifiers whose thresholds ngspice drew with the kit's library tt_mm spread by 4.82 mV.",
			run: () => {
				const checks = [];
				const { document: drawn, words } = example("chip_offset");
				let notes = '';
				for (const { text } of drawn.notes) notes += text + '\n';
				const is_chip = ({ type }) => type.endsWith("_sky130");
				// How its offset spreads over its runs, with its gates times as wide and as long: { first, spread }, in V.
				const spread_of = (times, runs = null) => {
					const { document } = example("chip_offset");
					for (const part of document.parts)
						if (is_chip(part)) Object.assign(part.values, { width: part.values.width * times, length: part.values.length * times });
					if (runs) {
						document.sweep.outer.runs = runs;
						document.sweep.inner.points = 7;
					}
					const { steps } = work.finish(lookup, analyses.work(document, circuit.compile(document), document.sweep));
					const numbers = [];
					for (const { number } of steps) numbers.push(number);
					return { first: numbers[0], spread: tolerances.histogram(numbers.slice(1)) };
				};
				const millivolts = (value, digits) => (value * 1e3).toFixed(digits).replace('-', '−');
				const [as_drawn, larger] = [spread_of(1), spread_of(2)];
				const says_so = (label, text, told) => checks.push(says(label + ", " + told, text, told));
				says_so("As drawn", words, millivolts(as_drawn.first, 2) + " mV as drawn");
				says_so("Its 200 runs", words, "from " + millivolts(as_drawn.spread.low, 1) + " to " + millivolts(as_drawn.spread.high, 1) + " mV, with a standard deviation of " + millivolts(as_drawn.spread.deviation, 1) + " mV");
				says_so("Four times the gate", words, "that halves, to " + millivolts(larger.spread.deviation, 1) + " mV");
				says_so("And its note", notes, "from " + millivolts(as_drawn.spread.deviation, 1) + " to " + millivolts(larger.spread.deviation, 1) + " mV");

				// What each threshold alone does to it, for each V: at rest, a hundredth of a mV to either side.
				let squares = 0;
				for (const { id, type, values } of drawn.parts) {
					if (!is_chip({ type: type })) continue;
					const at = (offset) => {
						const { document } = example("chip_offset");
						document.settings.options = { reltol: 1e-9, vntol: 1e-12, abstol: 1e-15 };
						for (const part of document.parts)
							if (part.id === id) part.values.offset = offset;
						return read(solved(document), document.probes[0]);
					};
					const slope = (at(1e-5) - at(-1e-5)) / 2e-5;
					squares += (slope * sky130.deviation(values.device, values.width, values.length)) ** 2;
					checks.push(check(id + ", mV of OUT for each mV of its threshold", abs(slope) > 0.5 && abs(slope) < 1, slope, "0.5 to 1, either way"));
				}
				const expected = sqrt(squares);
				// Three times what so many draws leave open: a deviation of n is known to 1 in √(2n).
				checks.push(near("1,000 runs, against the four together, " + millivolts(expected, 2) + " mV", spread_of(1, 1000).spread.deviation / expected, 1, 3 / sqrt(2000), "none"), near("What ngspice drew, 1,400", 4.823e-3 / expected, 1, 3 / sqrt(2800), "none"));
				return checks;
			}
		},
		{
			id: "chip_examples",
			group: "Chip transistors",
			title: "The gates of a chip in two examples, against their words",
			about: "The inverter that drives four of its kind: its delays and the energy of a period, from the supply's current, at three corners. The ring: its frequency at three corners and the time for each of its five gates. Each number in the words of the two examples is the one that the circuit gives, as the page runs it.",
			run: () => {
				const checks = [];
				// A run as the page has it: rows of the time, the probes on nets, and the supply's current out of it.
				const run = (id, corner, seconds) => {
					const { document, words } = example(id);
					if (corner !== "tt") document.settings.corner = corner;
					const { compiled, engine } = solved(document);
					const nodes = [];
					for (const probe of document.probes)
						if (probe.x !== undefined) nodes.push(circuit.probe_node(compiled, probe.x, probe.y));
					const rows = [];
					engine.start_transient(document.settings.rate / 240);
					engine.on_sample = () => {
						const row = [engine.now];
						for (const node of nodes) row.push(engine.voltage(node));
						row.push(-engine.measure("V1").current);
						rows.push(row);
					};
					const result = engine.advance(seconds);
					if (!result.ok) throw new Error(result.message);
					return { rows: rows, words: words };
				};
				// When a column passes half of 1.8 V, up or down.
				const crossings = (rows, column, rising) => {
					const times = [];
					for (let index = 1; index < rows.length; index++) {
						const [before, after] = [rows[index - 1][column], rows[index][column]];
						if (before < 0.9 === after < 0.9 || after > before !== rising) continue;
						times.push(rows[index - 1][0] + (rows[index][0] - rows[index - 1][0]) * (0.9 - before) / (after - before));
					}
					return times;
				};
				const tells = (label, words, text) => checks.push(says(label + ", " + text, words, text));
				const delays = {};
				let inverter = '';
				for (const corner of ["tt", "ss", "ff"]) {
					const { rows, words } = run("chip_inverter", corner, 4e-9);
					inverter = words;
					delays[corner] = [];
					// Its second period, from 2 ns on.
					for (const rising of [true, false]) delays[corner].push(((crossings(rows, 2, !rising)[1] - crossings(rows, 1, rising)[1]) * 1e12).toFixed(0));
					if (corner !== "tt") continue;
					let charge = 0;
					for (let index = 1; index < rows.length; index++)
						if (rows[index][0] > 2e-9) charge += (rows[index][3] + rows[index - 1][3]) / 2 * (rows[index][0] - rows[index - 1][0]);
					tells("The energy of a period", words, "a whole period takes " + (1.8 * charge * 1e15).toFixed(0) + " fJ");
				}
				tells("Its output falls", inverter, "falls " + delays.tt[0] + " ps after A (P1) rises");
				tells("It rises", inverter, "rises " + delays.tt[1] + " ps after A falls");
				tells("Slow and fast", inverter, delays.ss.join(" and ") + " ps with slow transistors, " + delays.ff.join(" and ") + " ps with fast ones");
				const frequencies = {};
				let ring = '';
				for (const corner of ["tt", "ss", "ff"]) {
					const { rows, words } = run("chip_ring", corner, 4.5e-9);
					ring = words;
					const times = crossings(rows, 2, true).slice(2);
					const period = (times[times.length - 1] - times[0]) / (times.length - 1);
					frequencies[corner] = (1e-9 / period).toFixed(2) + " GHz";
					if (corner !== "tt") continue;
					// With finer tolerances it is 2.965 GHz, and in ngspice too: at the page's a ring is a little slower.
					const [, told] = /a square wave of ([\d.]+) GHz/.exec(words);
					checks.push(near("The ring's frequency, of the " + told + " GHz in its words", 1e-9 / period / Number(told), 1, 5e-3, "none"));
					tells("The time for each gate", words, (period / 10 * 1e12).toFixed(0) + " ps for each gate");
				}
				tells("Slow and fast", ring, frequencies.ss + " with slow transistors, " + frequencies.ff + " with fast ones");
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
