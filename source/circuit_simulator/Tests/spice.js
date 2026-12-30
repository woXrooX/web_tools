/*
	circuit_simulator: tests of the files vendors publish (roadmap step 4.1) and of expressions (roadmap step 4.2), run
	by run.js in Node.

	The parser (Spice.js): numbers, comments, continuation lines, model cards, parameters, expressions, subcircuits and
	their flattening with traceable names; every refusal, each with its reason, never a guess. The vendors' own lines, as
	Reference/*.cir quotes them, read to exactly the numbers of Models.js; National's LM741 reads whole, and its text in
	Vendor.js is its file in Models/.
	Files a licence keeps out of this repository are tested where you have them: put Nexperia's 1N4148.txt or Würth's
	WL-TMRW.lib in Models/Local/, which git ignores, and models_local compares them too.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const file_system = require("node:fs");
const path = require("node:path");

const models_folder = path.join(__dirname, "..", "Models");
const reference_folder = path.join(__dirname, "..", "Reference");

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const spice = lookup("Spice");
	const expression = lookup("Expression");
	const models = lookup("Models");
	const vendor = lookup("Vendor");
	const engine_class = lookup("Engine");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, Object.is(value, expected), String(value), String(expected));
	const alike = (label, value, expected) => check(label, sorted(value) === sorted(expected), sorted(value), sorted(expected));
	// What work throws starts with, or holds, words.
	const refuses = (label, work, words) => {
		try {
			work();
		}
		catch (error) {
			return check(label, error.message.includes(words), error.message, '…' + words + '…');
		}
		return check(label, false, "read", '…' + words + '…');
	};
	const flat = (text, name, nodes, options = {}) => spice.flatten(spice.parse(text, options), name, { id: "X1", nodes: nodes, parameters: options.parameters });
	// The DC solution of a subcircuit between a source on node 1 and ground.
	const solved = (text, name, volts, options = {}) => {
		const elements = [{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "dc", value: volts } }, { id: "RL", kind: "resistor", nodes: [2, 0], resistance: 1000 }];
		const engine = new engine_class(spice.numbered(3, elements.concat(flat(text, name, [1, 2], options).elements)));
		const result = engine.operating_point();
		if (!result.ok) throw new Error(result.message);
		return engine.voltage(2);
	};
	const value = (text) => expression.constant(expression.parse(text), {});
	const close = (label, found, expected) => check(label, Math.abs(found - expected) <= 1e-9 * Math.abs(expected) + 1e-12, String(found), String(expected));
	const body = (line) => ".subckt S 1 2\n" + line + "\n.model DX D(IS=1E-15)\n.model QX NPN(BF=50)\n.model MX NMOS(VTO=1)\n.ends";
	return [
		{
			id: "spice_numbers",
			group: "SPICE files",
			title: "Numbers and scale factors",
			about: "SPICE's scale factors, where M is milli and MEG mega, letters after them ignored, and the double nearest the decimal; what dialects read differently is refused.",
			run: () => {
				const checks = [];
				for (const [text, expected] of [["1k", 1e3], ["4.7MEG", 4.7e6], ["95.493MEG", 95.493e6], ["6.734f", 6.734e-15], ["66.78m", 66.78e-3], ["1.6MA", 1.6e-3], ["0.65V", 0.65], [".7371", 0.7371], ["5.827E+9", 5.827e9], ["60.3614P", 60.3614e-12], ["10uF", 10e-6], ["1mil", 25.4e-6], ["3G", 3e9], ["2T", 2e12], ["-20N", -20e-9], ["239.5n", 239.5e-9]]) checks.push(same(text, expression.number(text).value, expected));
				for (const [text, words] of [["1A", "atto"], ["4k7", "agree"], ["1,5", "agree"], ["abc", "not a number"], ['', "not a number"]]) {
					const problem = expression.number(text).problem || "read";
					checks.push(check('"' + text + "\" refused", problem.includes(words), problem, '…' + words + '…'));
				}
				return checks;
			}
		},
		{
			id: "spice_expressions",
			group: "SPICE files",
			title: "Expressions",
			about: "Operators in ngspice-47's order, checked against the values it prints, and each refusal.",
			run: () => {
				const checks = [];
				for (const [text, expected] of [["1 + 2 * 3", 7], ["-2^2", -4], ["2^-1", 0.5], ["2^3^2", 64], ["2**3", 8], ["(1 + 2) * 3", 9], ["10 / 4 / 5", 0.5], ["1 < 2 && 3 > 4", 0], ["1 < 2 || 3 > 4", 1], ["!0", 1], ["2 > 1 ? 5 : 6", 5], ["0 ? 5 : 1 ? 7 : 8", 7], ["max(3, 4) - min(3, 4)", 1], ["limit(5, 0, 2)", 2], ["log(10)", Math.LN10], ["log10(1000)", 3], ["pwrs(-2, 2)", -4], ["int(7 / 2)", 3], ["int(-7 / 2)", -3], ["floor(-7 / 2)", -4], ["ceil(-7 / 2)", -3], ["2 * pi", 2 * Math.PI], ["1k + 1m", 1000.001], ["if(0, 1, 2)", 2]]) checks.push(close(text, value(text), expected));
				const parse = (text, options) => () => expression.parse(text, options);
				checks.push(
					refuses("Empty", parse(''), "empty"),
					refuses("1 +", parse("1 +"), "ends too soon"),
					refuses("(1", parse("(1"), "missing"),
					refuses("1 2", parse("1 2"), "not expected"),
					refuses("sinc(1)", parse("sinc(1)"), "no function"),
					refuses("max(1)", parse("max(1)"), "takes 2 values"),
					refuses("pwr(1, 2)", parse("pwr(1, 2)"), "differently"),
					refuses("ddt(V(1))", parse("ddt(V(1))"), "memory"),
					refuses("table(1, 2)", parse("table(1, 2)"), "not read"),
					refuses("LTspice's ^", parse("2 ^ 3", { ltspice: true }), "exclusive or"),
					refuses("V(1, 2, 3)", parse("V(1, 2, 3)"), "takes one net"),
					refuses("1 # 2", parse("1 # 2"), "not read"),
					refuses("An unknown name", () => value("speed * 2"), "speed"),
					refuses("A voltage in a parameter", () => expression.constant(expression.parse("V(1)"), { node: () => 1 }), "cannot depend"),
					refuses("Time in a parameter", () => value("time"), "no value"),
					refuses("1 / 0 in a parameter", () => value("1 / 0"), "no finite value"),
					refuses("Brackets 300 deep", parse('('.repeat(300) + '1' + ')'.repeat(300)), "too deeply")
				);
				return checks;
			}
		},
		{
			id: "spice_subset",
			group: "SPICE files",
			title: "Model files: what is read",
			about: "Comments, continuation lines, case, parameters with expressions, models and subcircuits inside subcircuits, and names that lead back to the file.",
			run: () => {
				const library = spice.parse("* a comment\n.MODEL d1 D (IS=1E-14\n* between\n+ N=1.5 ; the emission\n+ RS = {2 * r} CJO=1p)\n.param r=3\n.model q PNP BF=80 IKF=0.1 KF=1E-16 AF=1.2 KFN=0.5 $ noise\n");
				const card = spice.card(library.models.d1, { values: new Map([['r', 3]]), dialect: "ngspice" });
				const transistor = spice.card(library.models.q);
				const nested = ".param k=2\n.subckt OUTER in out PARAMS: r=1k\n.param half={r/2}\nR1 in mid {half}\nXa mid out INNER r={half*k}\n.subckt INNER a b r=5\nR1 a b {r}\n.ends INNER\n.ends\n";
				const inside = flat(nested, "outer", [1, 2]);
				const ids = [];
				for (const element of inside.elements) ids.push(element.id + ' ' + element.nodes.join('-') + ' ' + element.resistance);
				const wider = flat(nested, "OUTER", [1, 2], { parameters: { r: 4000 } });
				// K before the inductors that it couples, as files often have it, and of three windings.
				const couplings = [];
				for (const element of flat(".subckt S 1 2\nL1 1 0 1m\nL2 2 0 4m\nL3 3 0 9m\nR3 3 0 1k\nK1 L1 L2 L3 {1-0.1}\nL4 4 0 1m\nR4 4 0 1k\nkm l4 L1 -0.5\n.ends", 'S', [1, 2]).elements)
					if (element.kind === "mutual") couplings.push(element.id + ' ' + element.inductors.join('-') + ' ' + element.coupling);
				// T, by its delay and by a frequency and a length in wavelengths, a quarter where that is left out.
				const lines = [];
				for (const element of flat(".subckt S 1 2\nT1 1 0 3 0 Z0=50 TD=10n\nT2 3 0 4 0 zo = {25*3} f=100meg nl=0.3\nT3 4 0 2 0 Z0=75 F=50MEG\nR1 2 0 1k\n.ends", 'S', [1, 2]).elements)
					if (element.kind === "line") lines.push(element.id + ' ' + element.nodes.join('-') + ' ' + element.impedance + ' ' + Number(element.delay.toPrecision(12)));
				const sources = ".subckt S 1 2\nE1 3 0 1 0 2\nG1 0 2 3 0 1m\nV1 4 0 0\nR4 3 4 1k\nF1 0 2 V1 0.5\nH1 5 0 V1 100\nR5 5 0 1k\nB1 0 2 I = V(5)/1k\n.ends";
				return [
					alike("A diode's card", card.model, { is: 1e-14, n: 1.5, rs: 6, cjo: 1e-12 }),
					alike("A transistor's card, with its flicker noise", transistor.model, { type: "PNP", bf: 80, ikf: 0.1, kf: 1e-16, af: 1.2 }),
					check("What is not modeled is left out, with a note", transistor.notes.length === 1 && transistor.notes[0].includes("KFN"), transistor.notes.join(' '), "a note on KFN"),
					same("Flattened", ids.join(", "), "X1.R1 1-X1.mid 500, X1.Xa.R1 X1.mid-2 1000"),
					same("With r = 4 kΩ", wider.elements[1].resistance, 4000),
					same("K of three inductors, and of two (roadmap step 8.5)", couplings.join(", "), "X1.K1_1_2 X1.L1-X1.L2 0.9, X1.K1_1_3 X1.L1-X1.L3 0.9, X1.K1_2_3 X1.L2-X1.L3 0.9, X1.km X1.L4-X1.L1 -0.5"),
					same("T by each of its forms (roadmap step 8.6)", lines.join(", "), "X1.T1 1-0-X1.3-0 50 1e-8, X1.T2 X1.3-0-X1.4-0 75 3e-9, X1.T3 X1.4-0-2-0 75 5e-9"),
					// 1 V in: E 2 V; G 2 mA, F half of 2 mA, B (0.2 V) / 1 kΩ = 0.2 mA, all into 1 kΩ.
					close("E, G, F, H and B in one subcircuit, solved", solved(sources, "S", 1), 3.2),
					close("POLY(1): 1 mV + V", solved(".subckt S 1 2\nE1 2 0 POLY(1) 1 0 1E-3 1\n.ends", "S", 0.5), 0.501),
					// SPICE2's order for two inputs: constant, x, y, x², x y, y²: 1 + 2 x + 3 y + 4 x² + 5 x y + 6 y² at x 0.5, y 1.
					close("POLY(2): six coefficients in SPICE2's order", solved(".subckt S 1 2\nV9 9 0 1\nE1 2 0 POLY(2) (1,0) (9,0) 1 2 3 4 5 6\n.ends", "S", 0.5), 1 + 1 + 3 + 1 + 2.5 + 6),
					close("PSpice's VALUE = {…}", solved(".subckt S 1 2\nE1 2 0 VALUE = {V(1) * 3}\n.ends", "S", 0.5, { dialect: "pspice" }), 1.5),
					// Roadmap step 4.4: a MOSFET of W/L 2 as a source follower, 1 mA/V² × 2: I = (V(1) − V(2) − 1)², the load 1 kΩ, so at 4 V in 3 − v = √(v / 1 kΩ / 1 mA/V²): v = 3 + 1/2 − √(3 + 1/4), but for the junctions' GMIN.
					check("A MOSFET with W and L", Math.abs(solved(".subckt S 1 2\nVD 9 0 10\nM1 9 1 2 2 MX W=20u L=10u\n.model MX NMOS(VTO=1 KP=1m)\n.ends", "S", 4) - (3.5 - Math.sqrt(3.25))) < 1e-6, String(solved(".subckt S 1 2\nVD 9 0 10\nM1 9 1 2 2 MX W=20u L=10u\n.model MX NMOS(VTO=1 KP=1m)\n.ends", "S", 4)), String(3.5 - Math.sqrt(3.25))),
					// PSpice's switch, fully on: RON, 1 kΩ, into the 1 kΩ load; and halfway, √(RON ROFF) = 10 kΩ.
					close("A VSWITCH closed", solved(".subckt S 1 2\nS1 1 2 1 0 SX\n.model SX VSWITCH(RON=1k ROFF=100k VON=2 VOFF=1)\n.ends", "S", 3), 1.5),
					close("A VSWITCH halfway", solved(".subckt S 1 2\nS1 1 2 1 0 SX\n.model SX VSWITCH(RON=1k ROFF=100k VON=2 VOFF=1)\n.ends", "S", 1.5), 1.5 / 11),
					close("A resistor's TC", flat(".subckt S 1 2\nR1 1 2 1k TC=1m,2u\n.ends", "S", [1, 2]).elements[0].tc1, 1e-3),
					close("A quoted parameter", solved(".subckt S 1 2 g='1+2'\nE1 2 0 1 0 g\n.ends", "S", 0.5), 1.5)
				];
			}
		},
		{
			id: "spice_refusals",
			group: "SPICE files",
			title: "Model files: what is refused, and why",
			about: "Encrypted files, other dialects' own features, parameters the tool does not model, and broken lines: each refused with its line and its reason.",
			run: () => {
				const checks = [];
				const parse = (label, text, words, options) => checks.push(refuses(label, () => spice.parse(text, options), words));
				const line = (label, text, words, options) => checks.push(refuses(label, () => flat(body(text), "S", [1, 2], options), words));
				const card = (label, text, words) => checks.push(refuses(label, () => spice.card(Object.values(spice.parse(text).models)[0]), words));
				parse("LTspice's encryption", "* LTspice Encrypted File\n* 3A 4B\n", "encrypted");
				parse("PSpice's encryption", ".subckt A 1 2\n$CDNENCSTART\n89ab\n$CDNENCFINISH\n.ends", "encrypted");
				parse("HSPICE's .prot", ".subckt A 1 2\n.prot\nxx\n.unprot\n.ends", "encrypted");
				parse("A binary file", "\0\u0001", "no text file");
				parse("An unknown dialect", '', "Unknown dialect", { dialect: "hspice" });
				parse("An unknown command", ".lib other.lib", ".lib is not read");
				parse("A part outside a subcircuit", "R1 1 2 1k", "outside a .subckt");
				parse("+ with nothing before it", "+ N=1", "none before it");
				parse("No .ends", ".subckt A 1 2\nR1 1 2 1", "no .ends");
				parse(".ends with none open", ".ends", "none is open");
				parse(".ends of another name", ".subckt A 1 2\n.ends B", "names B");
				parse("No pins", ".subckt A\n.ends", "no pins");
				parse("A pin twice", ".subckt A 1 1\n.ends", "twice");
				parse("A subcircuit twice", ".subckt A 1 2\n.ends\n.subckt a 1 2\n.ends", "twice");
				parse("A model twice", ".model A D\n.model a D", "twice");
				parse("AKO", ".model A AKO:B D(N=2)", "AKO");
				parse("DEV tolerances", ".model A D(IS=1E-14 DEV=5%)", "DEV and LOT");
				parse("An open bracket", ".model A D(IS=1E-14", "bracket");
				parse("OPTIONAL: pins", ".subckt A 1 2 OPTIONAL: 3=0\n.ends", "OPTIONAL");
				parse("A parameter with no value", ".param x", "name = value");
				card("A diode with ISR", ".model A D(IS=1E-14 ISR=1E-9)", "ISR");
				card("A transistor with quasi-saturation", ".model A NPN(RCO=5)", "RCO");
				card("A transistor with a substrate capacitance", ".model A NPN(CJS=1p)", "CJS");
				card("A transistor with excess phase", ".model A NPN(PTF=30)", "PTF");
				card("A parameter twice", ".model A D(CJO=1p CJ0=2p)", "twice");
				card("A MOSFET of another level", ".model A NMOS(LEVEL=3 VTO=2)", "LEVEL to 3");
				card("A switch that turns at one voltage", ".model A VSWITCH(VON=1 VOFF=1)", "VON that is not its VOFF");
				card("An unknown name in an expression", ".model A D(IS={x})", 'x');
				// Roadmap step 9.1: a file may have a model that nothing in it uses, of whatever type.
				line("A model of another type", "D1 1 2 JX\n.model JX NJF(VTO=-2)", "NJF, which is not read");
				line("A switch with a hysteresis", "S1 1 2 1 0 SX\n.model SX SW(VT=1 VH=0.5)", "hysteresis");
				line("What a MOSFET has not", "M1 1 2 0 0 MX SA=1u", "sa is not read");
				line("A part of no known kind", "J1 1 2 0 JX", "not read here");
				line("A missing model", "D1 1 2 DY", "not in the file");
				line("A model of the wrong type", "D1 1 2 QX", "type NPN");
				line("What a diode has not", "D1 1 2 DX LM=2", "lm is not read");
				line("An area below 0", "D1 1 2 DX -2", "above 0");
				line("A resistor of 0", "R1 1 2 0", "above 0");
				line("A resistor with no value", "R1 1 2", "needs two nodes and a value");
				line("A source of another shape", "V1 1 2 SFFM(0 1 1k 5 100)", `"SFFM" is not read`);
				line("A pulse of one value", "V1 1 2 PULSE(5)", "needs its two values");
				line("A pulse longer than its period", "V1 1 2 PULSE(0 5 0 1n 1n 2u 1u)", "shorter than its pulse");
				line("Points in time that go back", "V1 1 2 PWL(0 0 2u 5 1u 0)", "do not rise");
				line("A capacitor's start", "C1 1 2 1u IC=5", "IC is not read");
				line("A start that is no voltage", ".ic I(L1)=5", "gives voltages");
				line("A digital part", "A1 1 2 inverter", "XSPICE");
				line("TABLE", "E1 1 2 TABLE {V(1)} = (0,0) (1,1)", "TABLE");
				line("LAPLACE", "E1 1 2 LAPLACE {V(1)} = {1/(1+s)}", "LAPLACE");
				line("POLY with one coefficient", "E1 1 2 POLY(1) 1 2 5", "one coefficient");
				line("F with no source", "F1 1 2 V9 5", "no V9");
				line("F that reads a resistor", "R9 1 2 5\nF1 1 2 R9 5", "read only from");
				line("LTspice's ^", "B1 1 2 V = V(1)^2", "exclusive or", { dialect: "ltspice" });
				line("The same name twice", "R1 1 2 1\nr1 1 2 1", "twice");
				line("K of one inductor", "L1 1 2 1m\nK1 L1 0.5", "needs two inductors or more");
				line("K of a resistor", "L1 1 2 1m\nR1 1 2 1k\nK1 L1 R1 0.5", "which is no inductor");
				line("K of an inductor with itself", "L1 1 2 1m\nK1 L1 l1 0.5", "with itself");
				line("K above 1", "L1 1 2 1m\nL2 1 2 1m\nK1 L1 L2 1.2", "between −1 and 1 and not 0, not 1.2");
				line("K of 0", "L1 1 2 1m\nL2 1 2 1m\nK1 L1 L2 0", "between −1 and 1 and not 0, not 0");
				line("Two inductors coupled twice", "L1 1 2 1m\nL2 1 2 1m\nK1 L1 L2 0.5\nK2 L2 L1 0.5", "K1 already couples");
				line("T with three nodes", "T1 1 2 1 Z0=50 TD=1n", "needs four nodes");
				line("T without Z0", "T1 1 2 1 2 TD=1n", "has no Z0");
				line("T without a delay", "T1 1 2 1 2 Z0=50 NL=0.5", "needs TD, or F");
				line("T with Z0 below 0", "T1 1 2 1 2 Z0=-50 TD=1n", "must be above 0, not -50");
				line("T with a start of its own", "T1 1 2 1 2 Z0=50 TD=1n IC=1,0,1,0", "A run starts from the operating point");
				line("T with another parameter", "T1 1 2 1 2 Z0=50 TD=1n R=0.1", "T1's r is not read");
				line("A subcircuit that is not there", "X2 1 2 T", "not in the file");
				checks.push(
					refuses("A subcircuit that holds itself", () => flat(".subckt S 1 2\nX1 1 2 S\n.ends", "S", [1, 2]), "holds itself"),
					refuses("The wrong number of pins", () => flat(body("R1 1 2 1"), "S", [1]), "has 2 pins"),
					refuses("A parameter it does not have", () => flat(body("R1 1 2 1"), "S", [1, 2], { parameters: { z: 1 } }), "no parameter z"),
					refuses("The line is named", () => flat(body("R1 1 2"), "S", [1, 2]), "Line 2:")
				);
				return checks;
			}
		},
		{
			id: "models_vendor_text",
			group: "SPICE files",
			title: "The vendors' own lines read to the numbers of Models.js",
			about: "The 1N4148's and the red LED's subcircuits as the ngspice netlists quote them, and the transistors' model lines: every number equal, bit for bit. The LM741's file in Models/ is its text in Vendor.js.",
			run: () => {
				const checks = [];
				const quoted = (name) => file_system.readFileSync(path.join(reference_folder, name + ".cir"), "utf8");
				const subcircuit = (name) => quoted(name).match(/\.subckt[\s\S]*?\.ends/i)[0];
				const same_circuit = (label, name, quoted_name, card, except = /^$/) => {
					const nodes = [1, 2, 3, 4, 5, 6, 7, 8].slice(0, spice.parse(card.circuit).subcircuits[card.subcircuit.toLowerCase()].pins.length);
					const text = quoted(name).split(new RegExp("(?=^\\.subckt " + quoted_name + "\\b)", "im"))[1].split(/^\.ends.*$/im)[0] + ".ends";
					// Inner nodes and ids, by their order: the names differ, the circuit may not.
					const shape = (elements) => spice.numbered(9, elements).elements.filter((element) => element.kind !== "hold" && !except.test(element.id)).map((element) => element.kind + ' ' + element.nodes.join('-') + ' ' + sorted(Object.assign({}, element.model || element, { id: '', nodes: '' }))).join(" | ");
					const theirs = shape(flat(text, quoted_name, nodes).elements);
					const ours = shape(spice.part(card, "X1", nodes).elements);
					return [check(label + "'s circuit", ours === theirs, ours, theirs)];
				};
				const diode = flat(subcircuit("dc_diode_curve"), "N4148", [1, 0]);
				checks.push(alike("1N4148's diode", diode.elements[1].model, models.diodes["1N4148"].model));
				checks.push(same("1N4148's parallel resistance", diode.elements[0].resistance, models.diodes["1N4148"].parallel_resistance));
				checks.push(alike("The red LED", flat(subcircuit("dc_led_curve"), "LEDRED", [1, 0]).elements[0].model, models.diodes["151053RS03000"].model));
				for (const [part, name] of [["2N3904", "dc_bjt_2n3904"], ["2N3906", "dc_bjt_2n3906"], ["2N2222A", "dc_bjt_2n2222a"]]) checks.push(alike(part, spice.card(Object.values(spice.parse(quoted(name).match(/^\.model .*$/m)[0]).models)[0]).model, models.transistors[part].model));
				// Roadmap step 4.4: each MOSFET's circuit in Models.js against the subcircuit its ngspice netlist quotes, part by part.
				for (const [part, name] of [["2N7000", "dc_mos_2n7000"], ["BS170", "dc_mos_bs170"], ["BS250", "dc_mos_bs250"]]) checks.push(...same_circuit(part, name, 'P' + part, models.mosfets[part]));
				// Roadmap steps 4.7 and 4.8: the chips' circuits. ngspice has no VSWITCH, so the netlist writes the 7805's as the expression it stands for (Reference/dc_7805_line.cir): that one part is left out here, and the curves compare it.
				checks.push(...same_circuit("LM7805", "dc_7805_line", "LM7805", models.chips.LM7805, /REF$/));
				checks.push(...same_circuit("TLC555", "timer_astable", "TLC555", models.chips.TLC555));
				checks.push(...same_circuit("TLC555, one pulse", "timer_monostable", "TLC555", models.chips.TLC555));
				for (const name of Object.keys(vendor.files)) {
					const original = file_system.readFileSync(path.join(models_folder, name), "latin1").replace(/\r\n/g, '\n');
					checks.push(check(name + " in Vendor.js is Models/" + name, original === vendor.files[name].text, vendor.files[name].text.length + " characters", original.length + " characters, equal"));
				}
				const opamp = models.opamps.LM741;
				const parsed = spice.parse(vendor.files[opamp.file].text, { dialect: "pspice" });
				const part = spice.part(opamp, "U1", [1, 2, 3, 4, 5]);
				checks.push(same("LM741: pins", parsed.subcircuits["lm741/ns"].pins.length, opamp.pins.length));
				checks.push(same("LM741: parts, with the three that this tool adds", part.elements.length, 44));
				const rows = vendor.files[opamp.file].text.split('\n');
				for (const name of Object.keys(opamp.changes.lines)) {
					let found = 0;
					for (const row of rows)
						if (row.split(/\s/)[0] === name) found++;
					checks.push(same("LM741: lines of its file that " + name + " changes", found, 1));
				}
				checks.push(same("LM741: notes", part.notes.length, 0));
				return checks;
			}
		},
		{
			id: "models_licences",
			group: "SPICE files",
			title: "Every card names its licence and its file's",
			about: "Each vendor card says where it comes from and what lets it be here; each file in Models/ has its entry in Vendor.js, with its vendor, source, version and licence, and nothing else is there but Local/ and SkyWater's licence, a copy of which goes with the numbers of its kit: their file, Sky130Tables.js, names it, whose they are, where they came from and what was changed.",
			run: () => {
				const checks = [];
				for (const cards of models.groups())
					for (const name of Object.keys(cards)) {
						const card = cards[name];
						const whole = Boolean(card.source && card.licence && card.ratings.source && card.temperature.source);
						checks.push(check(name, whole, whole ? "complete" : "a field is missing", "source, licence, ratings, temperature"));
					}
				for (const name of file_system.readdirSync(models_folder)) {
					if (name === "Local" || name[0] === '.') continue;
					if (name === "SKY130.LICENSE") {
						const licence = file_system.readFileSync(path.join(models_folder, name), "utf8");
						const tables = file_system.readFileSync(path.join(models_folder, "..", "JavaScript", "Sky130Tables.js"), "utf8");
						const missing = [];
						for (const words of ["Models/" + name, "Copyright 2020 The SkyWater PDK Authors", "Apache License, Version 2.0", "https://github.com/fossi-foundation/skywater-pdk-libs-sky130_fd_pr", "Changed here:"])
							if (!tables.includes(words)) missing.push(words);
						if (!/^\s*Apache License\s+Version 2\.0, January 2004/.test(licence)) missing.push("the licence itself");
						checks.push(check("Models/" + name, missing.length === 0, missing.length ? "without " + missing.join(", ") : "complete", "the licence, named with its owner, source and changes by Sky130Tables.js"));
						continue;
					}
					const entry = vendor.files[name];
					const whole = Boolean(entry && entry.vendor && entry.url && entry.version && entry.licence);
					checks.push(check("Models/" + name, whole, whole ? "complete" : "no entry", "vendor, url, version, licence"));
				}
				return checks;
			}
		},
		{
			id: "models_local",
			group: "SPICE files",
			title: "Your own copies of the vendors' files",
			about: "Nexperia's 1N4148.txt and Würth's WL-TMRW.lib, if they are in Models/Local/, read whole and give the numbers of Models.js.",
			run: () => {
				const checks = [];
				for (const [file, dialect, name, part] of [["1N4148.txt", "pspice", null, "1N4148"], ["WL-TMRW.lib", "ltspice", "5mm_151053RS03000", "151053RS03000"]]) {
					const place = path.join(models_folder, "Local", file);
					if (!file_system.existsSync(place)) {
						checks.push(check(file, true, "not here, not compared", "equal where it is"));
						continue;
					}
					const library = spice.parse(file_system.readFileSync(place, "latin1"), { dialect: dialect });
					const elements = spice.flatten(library, name || Object.values(library.subcircuits)[0].name, { id: "X1", nodes: [1, 0] }).elements;
					for (const element of elements) {
						if (element.kind === "diode") checks.push(alike(file + ": " + part, element.model, models.diodes[part].model));
						else checks.push(same(file + ": " + element.id, element.resistance, models.diodes[part].parallel_resistance));
					}
				}
				return checks;
			}
		}
	];
}

// An object as text with its keys in order, so two compare whatever order they were written in.
function sorted(object) {
	const parts = [];
	for (const key of Object.keys(object).sort()) parts.push(key + ' ' + object[key]);
	return parts.join(", ");
}

module.exports = { tests: tests };
