/*
	circuit_simulator: tests of explanations (roadmap step 9.5): of what the solver notes of its own solve (SolveNotes.js, Engine.retrace), and of the words, the laws and the numbers that are made of it (Explanation.js), run by run.js in Node.

	Every number that an explanation shows has to be the engine's own. So a run with explanations is compared with the same run without, to the last bit; each law is worked out here from the numbers that stand beside it, and has to give the current
	or the voltage that the solver found; what a part adds to the equations has to come to the current that it measures; and Newton and Raphson's method is done here by itself for one diode, with nothing of the engine, and has to take the same steps.
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const blocks = lookup("Blocks");
	const engine_class = lookup("Engine");
	const notes_class = lookup("SolveNotes");
	const explanation = lookup("Explanation");
	const simulation_class = lookup("Simulation");
	const units = lookup("Units");
	const { check, same, near, says, joined } = draw.tools(lookup);
	const { E, abs, exp, max, pow, sqrt } = Math;

	// Examples that have every kind of element between them.
	const examples = ["junctions", "adjust", "converter", "joule_thief", "motor", "relay", "stepper", "opamps", "sources", "reflections", "mixed_signal", "half_adder", "h_bridge", "flasher", "mistakes", "chip_inverter", "heat"];

	// A document at its start: { document, compiled, engine, advance(seconds) }, or what stopped it.
	const started = (document) => {
		blocks.bind(document.blocks || []);
		const compiled = circuit.compile(document);
		const engine = new engine_class(structuredClone(compiled.netlist), document.settings.options);
		const found = engine.operating_point();
		if (!found.ok) throw new Error(found.message);
		engine.start_transient(document.settings.rate / 240);
		const advance = (seconds) => {
			const until = engine.now + seconds;
			while (engine.now < until) {
				const result = engine.advance(until, performance.now() + 1000);
				if (!result.ok) throw new Error(result.message);
			}
		};
		return { document: document, compiled: compiled, engine: engine, advance: advance };
	};
	// What the solver answers for a part, or for a net given by a node; and its explanation, or null where there is none.
	const asked = ({ compiled, engine }, chosen, start = false) => {
		const { plan, none } = explanation.target(compiled, chosen);
		return none ? { why: none } : notes_class.explain(engine, Object.assign({ start: start }, plan));
	};
	const explained = (running, id, { start = false, element = null } = {}) => {
		const answer = asked(running, { part: id }, start);
		return answer.why ? null : explanation.part(answer, { compiled: running.compiled, part: running.compiled.simulated.get(id), element: element });
	};
	// The place in a list of the one whose key is value.
	const place_of = (list, key, value) => {
		for (let place = 0; place < list.length; place++)
			if (list[place][key] === value) return place;
		return -1;
	};
	// The blocks of one kind in a section of an explanation, by the section's key.
	const blocks_of = ({ sections }, key, kind) => {
		const found = [];
		for (const section of sections)
			for (const block of section.key === key ? section.blocks : [])
				if (block.kind === kind) found.push(block);
		return found;
	};
	// The numbers that stand beside a part's laws, by their symbols.
	const numbers = (said) => {
		const values = {};
		for (const { symbol, value } of blocks_of(said, "doing", "values")[0].rows) values[symbol] = value;
		return values;
	};
	const laws = (said) => {
		const found = blocks_of(said, "doing", "laws");
		return found.length ? found[0].laws.join("; ") : '';
	};
	const state = (said) => blocks_of(said, "doing", "state")[0].text;

	// How fast an amount changes, from the numbers of the formula that is shown: backward Euler's, the trapezoidal rule's or Gear's.
	const rate = (v, amount, name) => {
		const step = v.h;
		if (v[amount + "_{2}"] !== undefined) {
			const before = v["h_{1}"];
			return (2 * step + before) / (step * (step + before)) * (v[amount] - v[amount + "_{1}"]) - step / (before * (step + before)) * (v[amount + "_{1}"] - v[amount + "_{2}"]);
		}
		if (v[name + "_{1}"] !== undefined) return 2 * (v[amount] - v[amount + "_{1}"]) / step - v[name + "_{1}"];
		return (v[amount] - v[amount + "_{1}"]) / step;
	};
	// A junction of a transistor: the exponential, and what SPICE has in its place below −3 N V_T.
	const junction = (v, voltage, ideality) => {
		const width = v[ideality] * v["V_{T}"];
		if (v[voltage] >= -3 * width) return v["I_{S}"] * (exp(v[voltage] / width) - 1);
		return -v["I_{S}"] * (1 + pow(3 * width / (E * v[voltage]), 3));
	};

	/*
		The laws of each kind of element, worked out from the numbers that are shown, by what law is shown: lists of [what the law gives, what is shown, the size of its terms]. v: the numbers; law: the laws as text.
		What rounds off is as large as the last digit of the largest term.
	*/
	const worked_out = {
		resistor: (v) => [[v.V / v.R, v.I, 0], [v.G * v.V, v.I, 0]],
		track: (v) => [[v.R * v.I, v.V, 1]],
		capacitor: (v) => {
			const list = [[v.C * v.V, v.Q, 0]];
			if (v.h !== undefined) list.push([rate(v, 'Q', 'I'), v.I, 4 * abs(v.Q) / v.h]);
			return list;
		},
		inductor: (v) => {
			let flux = v.L * v.I;
			for (let other = 1; v["M_{" + other + '}'] !== undefined; other++) flux += v["M_{" + other + '}'] * v["I_{" + other + '}'];
			const list = [[flux, v['Φ'], abs(v.L * v.I)]];
			if (v.h !== undefined) list.push([rate(v, 'Φ', 'V'), v.V, 4 * abs(v['Φ']) / v.h]);
			return list;
		},
		source: (v, law) => law.includes("I_{0}") ? [[v["I_{0}"], v.I, 0]] : [[v.E + (v.R || 0) * v.I, v.V, 1]],
		supply: (v, law) => law.includes("V_{set}") ? [[v["V_{set}"], v.V, 0]] : [[law.includes("I_{limit}") ? -v["I_{limit}"] : 0, v.I, 0]],
		switch: (v, law) => [law.startsWith('V') ? [0, v.V, 1] : [0, v.I, 0]],
		contact: (v) => [[v.V / v.R, v.I, 1e-6]],
		coil: (v) => {
			const list = [[v.R * v.I + v["dΦ / dt"], v.V, 1], [v.L * v.I, v['Φ'], 0]];
			if (v.h !== undefined) list.push([rate(v, 'Φ', "(dΦ / dt)"), v["dΦ / dt"], 4 * abs(v['Φ']) / v.h]);
			return list;
		},
		diode: (v, law) => {
			const [voltage, saturation, width, leak] = [v["V_{J}"], v["I_{S}"], v.N * v["V_{T}"], v.GMIN * v["V_{J}"]];
			if (law.includes("V_{B}")) return [[-saturation * exp(-(v["V_{B}"] + voltage) / width) + leak, v.I, 0]];
			if (law.includes("^{3}")) return [[-saturation * (1 + pow(3 * width / (E * voltage), 3)) + leak, v.I, saturation]];
			const ideal = saturation * (exp(voltage / width) - 1);
			return [[(law.includes("I_{KF}") && ideal > 1e-18 ? ideal / (1 + sqrt(ideal / v["I_{KF}"])) : ideal) + leak, v.I, saturation]];
		},
		controlled: (v, law) => law.includes("V_{−}") ? [[0, v["V_{+} − V_{−}"], 1]] : [[v.A * (v["V_{in}"] ?? v["I_{in}"]), v[law[0]], 0]],
		bjt: (v) => [
			[junction(v, "V_{BE}", "N_{F}"), v["I_{F}"], v["I_{S}"]], [junction(v, "V_{BC}", "N_{R}"), v["I_{R}"], v["I_{S}"]],
			[(v["I_{F}"] - v["I_{R}"]) / v["q_{B}"] - v["I_{BC}"], v["I_{C}"], abs(v["I_{F}"]) + abs(v["I_{R}"]) + abs(v["I_{BC}"])], [v["I_{BE}"] + v["I_{BC}"], v["I_{B}"], abs(v["I_{BE}"]) + abs(v["I_{BC}"])]
		],
		mosfet: (v, law) => {
			const [above, across, strength] = [v["V_{GS} − V_{TH}"], v["V_{DS}"], v['β'] * (1 + v['λ'] * v["V_{DS}"])];
			const current = law.startsWith("I_{D} = 0") ? 0 : law.includes("^{2}") ? strength / 2 * above * above : strength * (above - across / 2) * across;
			return [[v["V_{GS}"] - v["V_{TH}"], above, abs(v["V_{GS}"]) + abs(v["V_{TH}"])], [current, v["I_{D}"], 0]];
		},
		// What drops in the gate itself is not shown by itself, but is no more than what the words say.
		bsim4: (v) => [
			[max(0, abs(v["V_{GS}"] - v["V_{TH}"] - v["V_{GS} − V_{TH}"]) - 0.15e-3), 0, 1],
			[v['β'] * v["V_{GT}"] * (1 - v.A * v["V_{X}"] / (2 * (v["V_{GT}"] + 2 * v["V_{T}"]))) / (1 + v["V_{X}"] / v["V_{C}"]), v.G, 0],
			[v.F * v.G * v["V_{X}"], v["I_{D}"], 0]
		],
		winding: (v) => [[v.R * v.I + v["dΦ / dt"] + v.E, v.V, 1], [v.L * v.I, v['Φ'], 0], [(v.s ?? 1) * v["kω"], v.E, 1e-6]],
		// The solver lets its equation be off by ABSTOL, 1 pA.
		rotor: (v, law) => law.startsWith("kω = 0") ? [] : [[v["T / k"] - v["T_{F} / k"], v["(J / k^{2}) · d(kω) / dt"], 1e-3 / 1e-9]],
		half_bridge: (v) => [[v["I_{down}"] + v["I_{over}"] - v["I_{up}"] - v["I_{under}"], v.I, abs(v["I_{down}"]) + abs(v["I_{up}"])]],
		// The solver lets a temperature move by a millionth of a degree and RELTOL of it in its last solve, and its power with it.
		heat: (v, law) => [[law.includes("T_{0}") ? v["T_{0}"] + v.Z * v.P : law.includes("R_{θ}") ? v["T_{a}"] + v["R_{θ}"] * v.P : v["T_{a}"], v.T, 1e-6 / 1e-9]]
	};
	// How far a law is off, as a part of its size.
	const off = ([found, shown, size]) => abs(found - shown) / max(abs(found), abs(shown), size, 1e-300);

	// Goes through several moments of an example with every part and net of its top sheet: look(what, answer), what { part } or { node, group }.
	const each_moment = (id, moments, look) => {
		const running = started(circuit.example(id));
		const { document, compiled, advance } = running;
		const nodes = new Map();
		for (const [key, node] of compiled.node_of)
			if (!nodes.has(node)) nodes.set(node, compiled.group_of.get(key));
		for (let moment = 0; moment < moments; moment++) {
			if (moment > 0) advance(document.settings.rate * 0.083);
			for (const [part, { type }] of compiled.simulated)
				if (!parts.types[type].marker) look({ part: part }, asked(running, { part: part }, moment === 0), running);
			for (const [node, group] of nodes) look({ node: node, group: group }, asked(running, { node: node, group: group }, moment === 0), running);
		}
	};

	return [
		{
			id: "explain_same_run",
			group: "Explanations",
			title: "A run is the same with explanations and without",
			about: "The same circuits twice, once with an explanation asked for after every few steps, once without: every unknown of every one of 400 time points is the same, to the last bit. So looking at an explanation changes nothing.",
			run: () => {
				const checks = [];
				for (const id of ["converter", "half_adder", "motor", "relay", "mixed_signal", "reflections", "flasher", "heat"]) {
					const [plain, asking] = [started(circuit.example(id)), started(circuit.example(id))];
					const { rate: speed } = plain.document.settings;
					const [part] = asking.compiled.part_elements.keys();
					let [different, shown] = [0, 0];
					for (let point = 1; point <= 400; point++) {
						// Two engines of one circuit take the same steps, however long each call is.
						plain.advance(speed / 600);
						asking.advance(speed / 600);
						if (point % 3 === 0 && !asked(asking, { part: part }).why) shown++;
						if (plain.engine.now !== asking.engine.now) different++;
						for (let row = 0; row < plain.engine.unknowns; row++)
							if (!Object.is(plain.engine.solution[row], asking.engine.solution[row])) different++;
					}
					checks.push(same(id + ": numbers that differ", different, 0), check(id + ": explanations asked for", shown > 100, shown + " of 133", "more than 100"));
				}
				return checks;
			}
		},
		{
			id: "explain_solution",
			group: "Explanations",
			title: "The solver finds the same again, and says when it is done",
			about: "The last time step solved once more, with notes: its last iteration's equations hold at the run's own solution, and it stops at the first solve that moves nothing further than it may and leaves every part on its line, as what is noted of each iteration has it.",
			run: () => {
				const checks = [];
				for (const id of ["led", "converter", "transistors", "motor"]) {
					let [answers, worst, wrong, iterations] = [0, 0, 0, 0];
					each_moment(id, 12, (what, answer) => {
						if (answer.why) return;
						answers++;
						const solve = answer.solves[answer.solves.length - 1];
						const last = solve.iterations[solve.iterations.length - 1];
						if (!solve.ok || solve.count !== solve.iterations.length || last.moved !== null) wrong++;
						iterations += solve.count;
						if (!answer.whole) return;
						const { size } = answer;
						for (let row = 0; row < size; row++) {
							let [left, terms] = [-last.rhs[row], abs(last.rhs[row])];
							for (let column = 0; column < size; column++) {
								const term = last.cells[row * size + column] * answer.unknowns[column].value;
								left += term;
								terms = max(terms, abs(term));
							}
							worst = max(worst, abs(left) / max(terms, 1e-12));
						}
						// It is done when a solve moved nothing further than it may, and the next iteration finds every part on its line; each tenth iteration it also stops where all equations hold as exactly as they can.
						for (let place = 1; place < solve.count; place++) {
							const { by, allowed } = solve.iterations[place - 1].moved;
							let done = abs(by) <= allowed;
							for (const { held, open } of solve.iterations[place].elements) done = done && !held && !open;
							if (done !== (place === solve.count - 1) && solve.count % 10 !== 0) wrong++;
						}
					});
					checks.push(check(id + ": answers", answers > 50, answers + " with " + iterations + " iterations", "more than 50"), same(id + ": of them wrong", wrong, 0), near(id + ": what the solution leaves of an equation, of its terms", worst, 0, 1e-3, "none"));
				}
				return checks;
			}
		},
		{
			id: "explain_laws",
			group: "Explanations",
			title: "Each law gives what the solver found",
			about: "Every element of every part of 17 examples, at their starts and at 7 moments of their runs: the law that is shown, worked out from the numbers beside it, gives the current or the voltage that the solver found, to 1e-9 of its terms.",
			run: () => {
				const seen = new Map();
				const worst = new Map();
				const spoiled = [];
				for (const id of examples)
					each_moment(id, 8, ({ part }, answer, { compiled }) => {
						if (part === undefined || answer.why) return;
						for (const place of answer.asked) {
							const { id: element, kind } = answer.elements[place];
							const said = explanation.part(answer, { compiled: compiled, part: compiled.simulated.get(part), element: element });
							const values = numbers(said);
							for (const [symbol, value] of Object.entries(values))
								if (typeof value !== "number" || !Number.isFinite(value)) spoiled.push(id + ' ' + element + ' ' + symbol);
							if (/undefined|NaN|null|\[object/.test(JSON.stringify([said.title, said.moment, state(said), laws(said)]))) spoiled.push(id + ' ' + element);
							seen.set(kind, (seen.get(kind) || 0) + 1);
							for (const law of worked_out[kind] ? worked_out[kind](values, laws(said)) : []) worst.set(kind, max(worst.get(kind) || 0, off(law)));
						}
					});
				const checks = [];
				for (const kind of Object.keys(worked_out)) checks.push({ label: kind + ", " + (seen.get(kind) || 0) + " times", value: worst.has(kind) ? worst.get(kind) : NaN, limit: 1e-9, unit: "none", passed: worst.get(kind) <= 1e-9 });
				// Those without a law of one line: what they work with is told, and no more.
				for (const kind of ["behavioral", "line", "hold", "driver_input", "logic_input", "logic_output"]) checks.push(check(kind + ": explained", seen.get(kind) > 0, (seen.get(kind) || 0) + " times", "at least once"));
				checks.push(same("Numbers and words that are none", spoiled.slice(0, 5).join(", "), ''));
				return checks;
			}
		},
		{
			id: "explain_equations",
			group: "Explanations",
			title: "What a part adds to the equations is its current",
			about: "The same examples: the terms that an element adds to a net's equation, at the solution, come to the current that it measures there; the currents of all parts on a net add up to 0 within what the solver may leave; and in a small circuit each number of the matrix is the sum of what the parts named there put into it.",
			run: () => {
				let [flows, worst, sums, over, cells, cell_worst] = [0, 0, 0, 0, 0, 0];
				for (const id of examples)
					each_moment(id, 6, ({ part, node }, answer, { compiled, engine }) => {
						if (answer.why) return;
						const { solves, elements, unknowns, options } = answer;
						const { iterations } = solves[solves.length - 1];
						const last = iterations[iterations.length - 1];
						if (part !== undefined) {
							for (const place of answer.asked) {
								const { id: element, reading } = elements[place];
								const { nodes } = engine.device(element);
								const currents = reading.currents || [reading.current, -reading.current];
								const measured = new Map();
								for (const [end, at] of nodes.entries())
									if (at > 0 && currents[end] !== undefined) measured.set(engine.row(at), (measured.get(engine.row(at)) || 0) + currents[end]);
								const comes = new Map(answer.flows[place]);
								// At the start the numbers are those of an engine of its own. A model's inner nodes leave as much as the solver may.
								let size = options.abstol;
								for (const [row, column, value] of last.elements[place].entries) {
									const { value: at } = unknowns[place_of(unknowns, "row", column)];
									if (engine.unknown(row).kind === 'v') size = max(size, abs(value * at) * 1e-9);
								}
								for (const [row, value] of comes)
									if (engine.unknown(row).node < 0 && engine.unknown(row).kind === 'v') size += abs(value);
								for (const [row, current] of measured) {
									flows++;
									worst = max(worst, abs((comes.get(row) || 0) - current) / (size + options.reltol * abs(current)));
								}
							}
							return;
						}
						const said = explanation.net(answer, { compiled: compiled, node: node, name: "net" });
						const { rows, sum, allowed } = blocks_of(said, "meets", "currents")[0];
						let total = 0;
						for (const { value } of rows) total += value;
						sums++;
						if (abs(total - sum) > 1e-12 * allowed + 1e-20 || abs(sum) > allowed) over++;
						for (const { cells: list } of blocks_of(said, "all", "matrix"))
							for (const { value, from } of list) {
								let [own, size] = [0, 1e-30];
								for (const { value: one } of from) {
									own += one;
									size = max(size, abs(one));
								}
								cells++;
								cell_worst = max(cell_worst, abs(own - value) / size);
							}
					});
				return [
					check("Currents compared", flows > 2000, String(flows), "more than 2000"), near("Worst of them, of what the solver may leave", worst, 0, 1, "none"),
					check("Nets", sums > 500, String(sums), "more than 500"), same("Of them with more left than allowed", over, 0),
					check("Numbers of a matrix", cells > 5000, String(cells), "more than 5000"), near("Worst of them, of its largest term", cell_worst, 0, 1e-12, "none")
				];
			}
		},
		{
			id: "explain_newton",
			group: "Explanations",
			title: "Newton and Raphson's method, step by step",
			about: "A source of 5 V, 1 kΩ and a 1N4148 at the start. Each voltage of the diode that the steps show is where the tangent of the step before crosses the line of the source and the resistor, or where SPICE's pnjlim holds it back to: both worked out here with the diode's own numbers, and nothing of the engine.",
			run: () => {
				const document = joined([["dc_voltage", { voltage: 5 }, ["in", "ground"]], ["resistor", { resistance: 1000 }, ["in", 'a']], ["diode_1n4148", {}, ['a', "ground"]]]);
				const running = started(document);
				const answer = asked(running, { part: "D1" }, true);
				const [solve] = answer.solves;
				const { elements: list } = running.compiled.netlist;
				const own = place_of(list, "id", "D1");
				const { iterations } = solve;
				const values = numbers(explained(running, "D1", { start: true }));
				const [saturation, width, series] = [values["I_{S}"], values.N * values["V_{T}"], values["R_{S}"]];
				const { gmin } = answer.options;
				// The other resistor across the 1N4148 of its model, beside its junction.
				const across = list[place_of(list, "id", "D1.R1")].resistance;
				const critical = width * Math.log(width / (Math.SQRT2 * saturation));
				// SPICE's pnjlim (devsup.c).
				const held = (wanted, before) => {
					if (wanted <= critical || abs(wanted - before) <= 2 * width) return wanted;
					if (before <= 0) return width * Math.log(wanted / width);
					const further = (wanted - before) / width;
					return further > 0 ? before + width * (2 + Math.log(further - 2)) : before - width * (2 + Math.log(2 - further));
				};
				let voltage = critical;
				let [worst_voltage, worst_current, compared] = [0, 0, 0];
				for (const { elements } of iterations) {
					const { working } = elements[own];
					worst_voltage = max(worst_voltage, abs(working.voltage - voltage));
					const current = saturation * (exp(voltage / width) - 1) + gmin * voltage;
					const slope = saturation / width * exp(voltage / width) + gmin;
					worst_current = max(worst_current, abs(working.current - current) / abs(current));
					compared++;
					// The tangent, I = slope · V + (current − slope · voltage), through the diode's own resistance, meets 5 V behind 1 kΩ beside the other resistor.
					const [from, behind] = [5 / (1 + 1000 / across), 1000 / (1 + 1000 / across) + series];
					const wanted = (from - behind * (current - slope * voltage)) / (1 + behind * slope);
					voltage = held(wanted, voltage);
				}
				return [
					check("Iterations", compared === solve.count && compared > 5, String(compared), "all, more than 5"), near("Voltage across the junction, worst of all steps", worst_voltage, 0, 1e-9, "volt"), near("Its current, worst, as a part of it", worst_current, 0, 1e-7, "none"),
					near("The junction ends at", iterations[iterations.length - 1].elements[own].working.voltage, voltage, 1e-5, "volt")
				];
			}
		},
		{
			id: "explain_states",
			group: "Explanations",
			title: "What a part is said to do at known points",
			about: "Parts held at voltages and currents that leave no doubt: a junction forwards, backwards and past its breakdown; a transistor in each of its regions, a MOSFET below its threshold, as a resistance and saturated, one that can be bought and one inside a chip; a supply at its voltage, at its limit and pushed above; a capacitor that charges and one that discharges.",
			run: () => {
				const checks = [];
				const source = (voltage, net) => ["dc_voltage", { voltage: voltage }, [net, "ground"]];
				const at = (list, id, { element = null, run = 0 } = {}) => {
					const running = started(joined(list));
					if (run) running.advance(run);
					return explained(running, id, { start: run === 0, element: element });
				};
				const states = (label, list, id, words, options) => checks.push(says(label, state(at(list, id, options)), words));
				states("A diode at 0.6 V", [source(0.6, 'a'), ["diode_1n4148", {}, ['a', "ground"]]], "D1", "forward biased");
				states("At −5 V", [source(-5, 'a'), ["diode_1n4148", {}, ['a', "ground"]]], "D1", "reverse biased");
				states("A 1N4001 at −60 V", [source(-60, 'a'), ["diode_1n4001", {}, ['a', "ground"]]], "D1", "breaks down");
				const transistor = (type, base, collector, words) => states(type + ", base " + base + " V, collector " + collector + " V", [source(base, 'b'), source(collector, 'c'), [type, {}, ['b', 'c', "ground"]]], "Q1", words);
				transistor("npn_2n3904", 0.65, 5, "active region");
				transistor("npn_2n3904", 0.75, 0.05, "saturated");
				transistor("npn_2n3904", 0, 5, "is off");
				transistor("npn_2n3904", -2, -2.65, "works backwards");
				transistor("pnp_2n3906", -0.65, -5, "active region");
				transistor("nmos_2n7000", 0, 5, "is off");
				transistor("nmos_2n7000", 10, 0.05, "linear region");
				transistor("nmos_2n7000", 2.5, 10, "saturated");
				transistor("pmos_bs250", -10, -0.05, "linear region");
				// Inside a chip (roadmap step 9.9), with the body on the source: at 0 V it still leaks.
				const chip = (type, gate, drain, words) => {
					const said = at([source(gate, 'g'), source(drain, 'd'), [type, {}, ['g', 'd', "ground", "ground"]]], "M1");
					checks.push(says(type + ", gate " + gate + " V, drain " + drain + " V", state(said), words));
					return numbers(said);
				};
				const off_state = chip("nmos_sky130", 0, 1.8, "gate is below its threshold");
				chip("nmos_sky130", 1.8, 0.05, "linear region");
				chip("nmos_sky130", 1.2, 1.8, "saturated");
				chip("pmos_sky130", 0, -1.8, "gate is below its threshold");
				chip("pmos_sky130", -1.8, -0.05, "linear region");
				chip("pmos_sky130", -1.2, -1.8, "saturated");
				// S, as it is said: the gate that far down leaves a tenth of the current.
				const tenth = chip("nmos_sky130", -off_state.S, 1.8, "gate is below its threshold");
				checks.push(near("S less at its gate leaves of its current", tenth["I_{D}"] / off_state["I_{D}"], 0.1, 0.01, "none"));
				const supply = (more, words) => states("A supply of 5 V and 1 A, " + more[0], [["bench_supply", { voltage: 5, current: 1 }, ['a', "ground"]], more], "PS1", words);
				supply(["resistor", { resistance: 100 }, ['a', "ground"]], "holds its voltage");
				supply(["resistor", { resistance: 1 }, ['a', "ground"]], "holds its current");
				states("A supply of 5 V held at 9 V", [["bench_supply", { voltage: 5, current: 1 }, ['a', "ground"]], source(9, 'a')], "PS1", "gives nothing");
				// 1 kΩ and 1 µF: from 0 V up to 5 V, after 1 ms. The current is what is left over 1 kΩ.
				const charging = [["pulse_voltage", { low: 0, high: 5, delay: 0, rise: 1e-9, fall: 1e-9, width: 5e-3, period: 10e-3 }, ["in", "ground"]], ["resistor", { resistance: 1000 }, ["in", 'a']], ["capacitor", { capacitance: 1e-6 }, ['a', "ground"]]];
				const [up, down] = [at(charging, "C1", { run: 1e-3 }), at(charging, "C1", { run: 6e-3 })];
				checks.push(says("A capacitor, after one time constant", state(up), "It charges"), near("Its voltage", numbers(up).V, 5 * (1 - exp(-1)), 0.01, "volt"), near("Its current", numbers(up).I, 5e-3 * exp(-1), 1e-5, "ampere"), says("And 1 ms after the pulse", state(down), "It discharges"));
				checks.push(says("At rest", state(at(charging, "C1")), "It is at rest"), says("What it is of", up.moment, "The last time step: "), says("And of the start", at(charging, "C1").moment, "the operating point"));
				const [open] = blocks_of(at([source(5, 'a'), ["toggle", { closed: false }, ['a', 'b']], ["resistor", {}, ['b', "ground"]]], "S1"), "doing", "laws");
				checks.push(same("An open switch: its law", open.laws[0], "I = 0"));
				return checks;
			}
		},
		{
			id: "explain_ohm",
			group: "Explanations",
			title: "Two resistors: every word and number by hand",
			about: "9 V over 1 kΩ and 2 kΩ. The middle is at 6 V, and its equation says so: 1 mS · (V(mid) − 9 V) + 500 µS · V(mid) = 0. The source has one more unknown, its current of −3 mA, and one more equation, V(in) = 9 V.",
			run: () => {
				const running = started(joined([["dc_voltage", { voltage: 9 }, ["in", "ground"]], ["resistor", { resistance: 1000 }, ["in", "mid"]], ["resistor", { resistance: 2000 }, ["mid", "ground"]]]));
				const said = explained(running, "R1", { start: true });
				const values = numbers(said);
				const { rows } = blocks_of(said, "adds", "equations")[0];
				const written = ({ of, terms }) => {
					const texts = [];
					for (const { value, unit, name } of terms) texts.push(units.format(value, unit) + ' ' + name);
					return of + ": " + texts.join(", ");
				};
				const node = running.compiled.part_nodes.get("R1")[1];
				const net = explanation.net(asked(running, { node: node }, true), { compiled: running.compiled, node: node, name: "mid" });
				const { rows: currents, sum } = blocks_of(net, "meets", "currents")[0];
				const [matrix] = blocks_of(said, "all", "matrix");
				const [names, equations, cells] = [[], [], []];
				for (const { name } of matrix.names) names.push(name);
				for (const { of, own } of matrix.rows) equations.push(of + (own ? "'s own" : ''));
				for (const { value } of matrix.cells) cells.push(value);
				const ground = explanation.net(asked(running, { node: 0 }, true), { compiled: running.compiled, node: 0, name: "ground" });
				return [
					same("Its law", laws(said), "I = V / R = G · V"), near("Its voltage", values.V, 3, 1e-12, "volt"), near("Its current", values.I, 3e-3, 1e-15, "ampere"), near("Its conductance", values.G, 1e-3, 1e-18, "siemens"),
					same("What it adds to the first net", written(rows[0]), "in: 1 mS V(in), -1 mS V(mid)"), same("And to the second", written(rows[1]), "mid: -1 mS V(in), 1 mS V(mid)"), near("Which comes to", rows[1].comes.value, -3e-3, 1e-15, "ampere"),
					same("The middle's parts", currents[0].name + ' ' + currents[1].name, "R1 R2"), near("From R1", currents[0].value, -3e-3, 1e-15, "ampere"), near("Into R2", currents[1].value, 3e-3, 1e-15, "ampere"), near("Together", sum, 0, 1e-15, "ampere"),
					same("The unknowns", names.join(' '), "V(in) V(mid) I(V1)"), same("The equations", equations.join(", "), "in, mid, V1's own"), same("The matrix", cells.join(' '), [1e-3, -1e-3, 1, -1e-3, 1e-3 + 5e-4, 0, 1, 0, 0].join(' ')), near("Its right side", matrix.right[2].value, 9, 0, "volt"),
					says("Ground", blocks_of(ground, "adds", "text")[0].text, "0 V by definition"), same("A formula on one line", explanation.plain("I_{S} · e^{V_{J} / (N · V_{T})}"), "IS · e^(VJ / (N · VT))"),
					same("Who put a number of the matrix there", explanation.cell(matrix, 1, 1), "V(mid) in the equation of mid: 1.5 mS. R1 (1 mS) and R2 (500 µS) put it there."), same("One part alone", explanation.cell(matrix, 2, 0), "V(in) in the own equation of V1: 1. V1 puts it there."),
					same("Where there is none", explanation.cell(matrix, 1, 2), "I(V1) in the equation of mid: 0. No part joins the two."), same("On the right side", explanation.cell(matrix, 2, 3), "The right side in the own equation of V1: 9 V. V1 puts it there.")
				];
			}
		},
		{
			id: "explain_pieces",
			group: "Explanations",
			title: "What stands below and above the line in a formula",
			about: "A formula is text with marks in it, _{…} for what stands below the line and ^{…} for what stands above it, where something may stand below again. The view draws it from its pieces, with each number on one line with its unit.",
			run: () => {
				const written = (law) => {
					const texts = [];
					for (const { text, place } of explanation.pieces(law)) texts.push((place < 0 ? "below " : place > 0 ? "above " : '') + '[' + text + ']');
					return texts.join(' ');
				};
				return [
					same("Nothing to mark", written("V / R"), "[V / R]"), same("Below the line", written("G · V_{J} + I_{1}"), "[G · V] below [J] [ + I] below [1]"),
					same("Below, in what is above", written("I_{S} · e^{V_{J} / (N · V_{T})}"), "[I] below [S] [ · e] above [V_{J} / (N · V_{T})]"), same("At the start", written("^{3}x"), "above [3] [x]"), same("An empty text", written(''), ''),
					same("A number with its unit", units.unbroken("V(OUT) by -34.7 mV, 1 µV or 2 S, 47 kΩ. 3 Steps, 5 VAC, R1 end 2").replaceAll('\u00a0', '_'), "V(OUT) by -34.7_mV, 1_µV or 2_S, 47_kΩ. 3 Steps, 5 VAC, R1 end 2")
				];
			}
		},
		{
			id: "explain_example",
			group: "Explanations",
			title: "The example's numbers",
			about: "The circuit “How the solver works” has four unknowns, and its texts name how many steps the start takes, from which voltage to which, and D1's resistance. A few microseconds later all of it can still be explained, C1 with a current and R1 by Ohm's law.",
			run: () => {
				const document = circuit.example("solver");
				let about = '';
				for (const example of circuit.examples)
					if (example.id === "solver") about = example.about;
				const running = started(document);
				const at_start = explained(running, "D1", { start: true });
				const [table] = blocks_of(at_start, "steps", "table");
				const steps = [];
				for (const { cells } of table.rows) steps.push(cells[1]);
				const [matrix] = blocks_of(at_start, "all", "matrix");
				const names = [];
				for (const { name } of matrix.names) names.push(name);
				const text = "Here it takes " + steps.length + " steps, from " + units.format(steps[0], "volt") + " to " + units.format(steps[steps.length - 1], "volt") + '.';
				running.advance(1.05e-3);
				const charging = numbers(explained(running, "C1"));
				const checks = [
					same("The unknowns", names.join(' '), "V(IN) V(OUT) I(V1) V(D1, junction)"), says("The example's text", about, "Four unknowns"), says("The first note", document.notes[0].text, text), says("D1's resistance", about, (numbers(at_start)["R_{S}"]).toFixed(2) + " Ω"),
					near("C1's current, from the numbers beside it", 2 * (charging.Q - charging["Q_{1}"]) / charging.h - charging["I_{1}"], charging.I, 1e-15, "ampere"), same("R1's law", laws(explained(running, "R1")), "I = V / R = G · V")
				];
				let parts_named = 0;
				for (const { id } of document.parts)
					if (["V1", "R1", "D1", "C1"].includes(id)) parts_named++;
				checks.push(same("The parts that the texts name", String(parts_named), '4'));
				return checks;
			}
		},
		{
			id: "explain_refused",
			group: "Explanations",
			title: "Where there is nothing to explain, it says why",
			about: "Logic, switch level, a block of one's own and a part with an open end have no equation, and a step in which a switch moved cannot be solved again: each says so in words. The start can always be shown.",
			run: () => {
				const checks = [];
				const refused = (label, running, chosen, words) => {
					blocks.bind(running.document.blocks || []);
					const { plan, none } = explanation.target(running.compiled, chosen);
					checks.push(says(label, plan ? "explained" : none, words));
				};
				const logic = started(circuit.example("glitches"));
				const [gate] = logic.compiled.simulated.keys();
				const [group] = logic.compiled.signals.keys();
				refused("A part of logic", logic, { part: gate }, "simulated as logic");
				refused("A net of logic alone", logic, { node: -1, group: group }, "Only logic is on this net");
				const adder = started(circuit.example("half_adder"));
				const [block] = adder.compiled.instances.keys();
				refused("A block of parts", adder, { part: block }, "Zoom in on it, and each of them can be explained");
				const logic_blocks = started(circuit.example("adders"));
				const [ripple] = logic_blocks.compiled.instances.keys();
				refused("A block of logic alone", logic_blocks, { part: ripple }, "all of it is simulated as logic");
				const switched = started(circuit.example("computer_transistors"));
				let module = null;
				for (const id of switched.compiled.simulated.keys())
					if (circuit.switched(switched.compiled, id)) module = module || id;
				refused("A block at switch level", switched, { part: module }, "runs as switches");
				const alone = started(joined([["dc_voltage", {}, ['a', "ground"]], ["resistor", {}, ['a', null]]]));
				refused("A resistor with an open end", alone, { part: "R1" }, "an end that reaches no other part");
				refused("A net with no part", alone, { node: -1, group: "nowhere" }, "No part of the circuit is on this net");
				const led = started(circuit.example("led"));
				led.advance(1e-3);
				checks.push(same("Before a switch moves", asked(led, { part: "R1" }).why, null));
				led.engine.set_switch("S1", true);
				const { why } = asked(led, { part: "R1" });
				checks.push(same("Right after it", why, "changed"), says("What that says", explanation.refusal(why), "Something changed at this very moment"), same("Its start", asked(led, { part: "R1" }, true).why, null));
				led.advance(1e-3);
				checks.push(same("A little later", asked(led, { part: "R1" }).why, null), says("Without a solution", explanation.refusal(notes_class.explain(null, { elements: [] }).why), "found no solution"), same("A part that is not there", notes_class.explain(led.engine, { elements: ["R99"] }).why, "changed"));
				return checks;
			}
		},
		{
			id: "explain_worker",
			group: "Explanations",
			title: "The page asks for it as for any other work",
			about: "The background simulation answers the command explain with plain data, which goes through a message whole, and with the same numbers as its own snapshot has.",
			run: () => {
				const document = circuit.example("junctions");
				blocks.bind(document.blocks || []);
				const compiled = circuit.compile(document);
				const simulation = new simulation_class();
				const send = (command) => {
					const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
					return answer ? structuredClone(answer.message, { transfer: answer.transfer }) : null;
				};
				send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: document.settings.rate / 240, probes: [], limits: circuit.limits(compiled, document) });
				const { plan } = explanation.target(compiled, { part: "R1" });
				const start = send({ type: "explain", id: 1, plan: Object.assign({ start: true }, plan) });
				const early = send({ type: "explain", id: 2, plan: plan });
				const snapshot = send({ type: "advance", until: document.settings.rate / 20, budget: Infinity });
				const now = send({ type: "explain", id: 3, plan: plan });
				const place = place_of(compiled.netlist.elements, "id", "R1");
				const [said] = [explanation.part(now.result, { compiled: compiled, part: compiled.simulated.get("R1") })];
				return [
					same("The start", start.type + ' ' + start.id + ' ' + start.result.why, "result 1 null"), same("Before the first time step", early.result.why, "start"), same("The last time step", now.id + ' ' + now.result.why, "3 null"), near("Its time", now.result.time, snapshot.now, 0, "second"),
					near("The current that it shows", numbers(said).I, snapshot.measurements[place * 3 + 1], 0, "ampere"), near("The voltage", numbers(said).V, snapshot.measurements[place * 3], 0, "volt")
				];
			}
		}
	];
}

module.exports = { tests: tests };
