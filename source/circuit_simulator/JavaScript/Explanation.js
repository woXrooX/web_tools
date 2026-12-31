/*
	circuit_simulator: what an explanation says (roadmap step 9.5): the words, the laws and the tables of a part, of a net and of a small circuit, made of what the solver noted of its own solve (SolveNotes.js). Without the DOM:
	ExplainView.js draws it, and Node tests it (Tests/explaining.js).

	Every number in it is one that the solver used or found; here they only get their names, their units and their places. The few that are worked out from two others that stand beside them, as a transistor's gain, say so.

	What is selected becomes what is asked of the solver (target), and its answer an explanation (part, net): { title, moment, sections }. title: what it is of. moment: which solve it is of, in words.
	sections: [{ key, heading, info, blocks }], in order: "doing", what the part does now and by which law, or "meets", the currents that meet at a net; "adds", what it adds to the equations, or the net's own; "steps", how the
	solver got there; and "all", every equation of the circuit where it has few. info: what is behind the heading's ⓘ. blocks, each { kind, ... }:
	- choice: { key, label, value, options }: what to look at, options [{ value, text }]: which of the part's elements, or which of the solves.
	- state: { text }: in a few words, how it is. text: { text }: sentences. laws: { laws }: formulas. In all of them, and in the labels and symbols below, _{} and ^{} stand around what is below and above the line (pieces, plain).
	- values: { caption, rows }: rows of { symbol, label, value, unit }: a symbol of the laws, what it is, and its number, in SI base units (Units).
	- equations: { head, rows }: head, what the three columns are; rows, [{ own, of, terms, constant, right, comes }]: own, whether it is a branch's own equation, or else the currents that leave a net; of, whose; terms, [{ value, unit, name, at }]: a number times an unknown, which is at at the solution;
	  constant, { value, unit }, what is added to them, for a net; right, what the terms add up to, for a branch's own; comes, what the net's come to at the solution.
	- currents: { rows, sum, allowed }: rows of { name, value }: the current that goes into each part from the net.
	- table: { caption, head, rows }: head, [{ text, unit }]; rows, [{ cells, note }], a cell a number of its column's unit, { value, unit } with its own, a text, or null; note, whether the row is one to notice.
	- matrix: { names, rows, cells, right, marked }: names of the unknowns, one for each column; rows, [{ own, of }]; cells, row after row, [{ value, unit, from }], from [{ name, value }], which parts put it there; right, [{ value, unit }]; marked, for each cell whether
	  what is explained has a part in it.
*/
class Explanation {
	/////////////////////////// Static

	/////////// Variables

	// Elements of a part that are named first, as they say most of what it does; and those that add nothing by themselves.
	static #first = ["bsim4", "mosfet", "bjt", "diode", "coil", "winding", "half_bridge", "behavioral", "controlled", "line", "inductor", "capacitor", "source"];
	static #silent = new Set(["mutual", "timing", "field", "body"]);

	// Each kind of element in a word or two, where a part has several.
	static #kinds = {
		resistor: "resistor", track: "resistance", capacitor: "capacitor", inductor: "inductor", source: "source", supply: "supply", switch: "switch", contact: "contact", coil: "coil", hold: "start", diode: "diode", controlled: "controlled source", behavioral: "source with an expression",
		bjt: "transistor", mosfet: "MOSFET", bsim4: "MOSFET", winding: "winding", rotor: "rotor", line: "transmission line", driver_input: "input", half_bridge: "output", logic_input: "input", logic_output: "output", heat: "heat"
	};

	// What the solver follows of each kind from one iteration to the next: numbers of what it works with (SolveNotes.js), each with its symbol and unit. A kind that is not here has straight laws, and there the unknowns say it all.
	static #followed = {
		diode: [["V_{J}", "voltage", "volt"], ['I', "current", "ampere"], ['G', "conductance", "siemens"]],
		bjt: [["V_{BE}", "vbe", "volt"], ["V_{BC}", "vbc", "volt"], ["I_{C}", "collector", "ampere"], ["I_{B}", "base", "ampere"], ["g_{m}", "gm", "siemens"]],
		mosfet: [["V_{GS}", "vgs", "volt"], ["V_{DS}", "vds", "volt"], ["I_{D}", "channel", "ampere"], ["g_{m}", "gm", "siemens"], ["g_{DS}", "gds", "siemens"]],
		bsim4: [["V_{GS}", "vgs", "volt"], ["V_{DS}", "vds", "volt"], ["I_{D}", "channel", "ampere"], ["g_{m}", "gm", "siemens"], ["g_{DS}", "gds", "siemens"]],
		behavioral: [["value", "value", null]],
		winding: [['I', "current", "ampere"], ['E', "back", "volt"]],
		rotor: [["kω", "speed", "volt"], ["T / k", "torque", "ampere"]],
		driver_input: [['V', "voltage", "volt"], ['I', "current", "ampere"]],
		half_bridge: [['V', "voltage", "volt"], ['I', "current", "ampere"]],
		logic_output: [['V', "voltage", "volt"], ['I', "current", "ampere"]],
		heat: [['T', "temperature", "celsius"], ['P', "power", "watt"]]
	};

	// How many unknowns the steps of a part with straight laws show at most.
	static #columns = 4;

	// What is on another sheet than the one that is open has this after its name.
	static #outside = ", outside";


	/////////// APIs

	/*
		What an explanation of what is selected needs of the solver: { part, plan, none }, or { node, plan, none } for a net. none: why there is nothing to ask it, in words, or null. part: its id on the open sheet. plan: what SolveNotes.explain takes, without start.
		compiled: the compiled sheet (Circuit.compile). chosen: { part }, or { node, group } of a net, its node in the netlist, -1 for none, and its group.
	*/
	static target(compiled, chosen) {
		if (chosen.part !== undefined) return this.#part_target(compiled, chosen.part);
		const { node = -1, group } = chosen;
		const target = { node: node, plan: null, none: null };
		if (compiled.signals.has(group) && node < 0) target.none = "Only logic is on this net, so it has a value, 0, 1, X or Z, and no voltage: there is no equation for it. The logic works it out from the outputs on it.";
		else if (Unwired.problems(compiled).nets.has(group) && !(node >= 0)) target.none = "All parts on this net are left out of the simulation, as they or what they need are not wired yet: there is no equation for it.";
		else if (node === undefined || node < 0) target.none = "No part of the circuit is on this net, so there is no equation for it.";
		else {
			const groups = [];
			for (const { ids } of this.meeting(compiled, node)) groups.push(ids);
			target.plan = { elements: [], node: node, groups: groups };
		}
		return target;
	}

	// The elements on a node of the netlist, those of one part together: [{ name, ids }], in the netlist's order; name, the part's, as this sheet has it.
	static meeting(compiled, node) {
		const { whole } = compiled;
		const owners = new Map();
		for (const [part, elements] of whole.part_elements)
			for (const element of elements) owners.set(element.id, part);
		const groups = new Map();
		for (const { id, nodes } of whole.netlist.elements) {
			if (!nodes.includes(node)) continue;
			const owner = owners.has(id) ? owners.get(id) : id;
			if (!groups.has(owner)) groups.set(owner, { name: this.#here(compiled, owner), ids: [] });
			groups.get(owner).ids.push(id);
		}
		return [...groups.values()];
	}

	/*
		The explanation of a part. answer: what SolveNotes.explain found, for the plan of target; part: the part, as the sheet has it; element: the id of the one of its elements to look at, or null for the first to name;
		solve: which of the solves to follow, its place, or null for the last one.
	*/
	static part(answer, { compiled, part, element = null, solve = null }) {
		const names = this.#names(compiled, answer);
		const pieces = this.#pieces(compiled, answer, part);
		const chosen = pieces[Math.max(this.#place_of(pieces, "id", element), 0)];
		const place = chosen.place;
		const { kind, reading } = answer.elements[place];
		const last = this.#last(answer).elements[place];
		const told = this.#told(kind, last.working, reading, answer, names);
		const doing = [];
		if (pieces.length > 1) {
			const options = [];
			for (const piece of pieces) options.push({ value: piece.id, text: piece.text });
			doing.push({ kind: "choice", key: "element", label: "To the solver it is " + pieces.length + " elements", value: chosen.id, options: options });
		}
		doing.push({ kind: "state", text: told.state }, { kind: "text", text: told.text });
		if (told.laws.length) doing.push({ kind: "laws", laws: told.laws });
		doing.push({ kind: "values", caption: "Its numbers", rows: told.rows });
		const rows = this.#equations(answer, names, [place]);
		const adds = [];
		if (rows.length) adds.push({ kind: "equations", head: ["Equation of", "It adds", "At the solution"], rows: rows }, this.#legend(answer, names, rows));
		else adds.push({ kind: "text", text: "Nothing: it takes no current now, and holds no voltage." });
		return {
			title: part.id + "  ·  " + Parts.types[part.type].label,
			moment: this.moment(answer),
			sections: [
				{ key: "doing", heading: "What it does", info: this.#info("doing", answer), blocks: doing },
				{ key: "adds", heading: "What it adds to the equations", info: this.#info("adds", answer), blocks: adds },
				{ key: "steps", heading: "How the solver got there", info: this.#info("steps", answer), blocks: this.#steps(answer, names, solve, this.#part_columns(answer, names, place, kind, rows)) },
				{ key: "all", heading: "All equations of this circuit", info: this.#info("all", answer), blocks: this.#matrix(answer, names, [place], null) }
			]
		};
	}

	/*
		The explanation of a net. node: its node in the netlist; name: what it is called; solve: as for a part.
	*/
	static net(answer, { compiled, node, name, solve = null }) {
		const names = this.#names(compiled, answer);
		const groups = this.meeting(compiled, node);
		const currents = [];
		for (const [index, group] of groups.entries()) currents.push({ name: group.name, value: answer.meets.currents[index] });
		const places = new Map();
		for (const [place, { id }] of answer.elements.entries()) places.set(id, place);
		const own = this.#place_of(answer.unknowns, "node", node);
		const adds = [];
		if (own < 0) adds.push({ kind: "text", text: "None. Ground is the point that every voltage is counted from: it is 0 V by definition, so there is nothing to find. Its equation would be the sum of all the others with the signs turned, and say nothing new." });
		else {
			const rows = [];
			for (const { name: part, ids } of groups) {
				const asked = [];
				for (const id of ids) asked.push(places.get(id));
				for (const row of this.#equations(answer, names, asked))
					if (row.place === own) rows.push(Object.assign(row, { of: part }));
			}
			adds.push({ kind: "text", text: "Each part on it adds the currents that leave the net into it. Together they are 0:" }, { kind: "equations", head: ["Part", "It adds", "At the solution"], rows: rows }, this.#legend(answer, names, rows));
		}
		const columns = [];
		if (own >= 0) {
			columns.push(this.#unknown_column(answer, names, own));
			for (const place of this.#beside(answer, own)) if (columns.length < this.#columns) columns.push(this.#unknown_column(answer, names, place));
		}
		const steps = own >= 0 ? this.#steps(answer, names, solve, { columns: columns, place: -1 }) : [{ kind: "text", text: "Nowhere: 0 V needs no solving." }];
		return {
			title: name,
			moment: this.moment(answer),
			sections: [
				{ key: "meets", heading: "What meets here", info: this.#info("meets", answer), blocks: [{ kind: "currents", rows: currents, sum: answer.meets.sum, allowed: answer.meets.allowed }] },
				{ key: "adds", heading: "Its equation", info: this.#info("adds", answer), blocks: adds },
				{ key: "steps", heading: "How the solver got there", info: this.#info("steps", answer), blocks: steps },
				{ key: "all", heading: "All equations of this circuit", info: this.#info("all", answer), blocks: this.#matrix(answer, names, [], own) }
			]
		};
	}

	// Which solve an answer is of, in words.
	static moment(answer) {
		if (answer.start || answer.step === null) return "The start: the operating point, where nothing changes any more.";
		const digits = Units.digits(answer.time, answer.step, 4);
		return "The last time step: " + Units.format(answer.step, "second") + " long, to " + Units.format(answer.time, "second", digits) + '.';
	}

	// Which parts put a number of the matrix there, in words: that of a row and a column of the block matrix, or, with as many columns as there are unknowns, that of the right side.
	static cell({ names, rows, cells, right }, row, column) {
		const { value, unit, from } = column < names.length ? cells[row * names.length + column] : right[row];
		const where = (column < names.length ? names[column].name : "The right side") + " in " + (rows[row].own ? "the own equation of " : "the equation of ") + rows[row].of + ": " + Units.format(value, unit) + ". ";
		const texts = [];
		for (const { name, value: part } of from)
			if (part !== 0) texts.push(name + (from.length > 1 ? " (" + Units.format(part, unit) + ')' : ''));
		if (!texts.length) return where + (column < names.length ? "No part joins the two." : "No part puts a known number here.");
		const last = texts.pop();
		return where + (texts.length ? texts.join(", ") + " and " + last + " put it there." : last + " puts it there.");
	}

	// Why there is no explanation, for an answer without one.
	static refusal(why) {
		if (why === "failed") return "The solver found no solution, so there are no numbers to explain. What stopped it stands in the list of problems.";
		return "Something changed at this very moment, as a value, a switch, a contact or an output of the logic, so the solver's last step cannot be shown again. Let it run on a little.";
	}

	/*
		A formula, or a text with symbols in it, in pieces: [{ text, place }], place 0 on the line, -1 below it and 1 above it. What is above the line may have something below its own line in it, which stands as it is: e^{V_{J} / …}.
	*/
	static pieces(law) {
		const pieces = [];
		let text = '';
		let at = 0;
		const push = (place) => {
			if (text) pieces.push({ text: text, place: place });
			text = '';
		};
		while (at < law.length) {
			const place = law.startsWith("_{", at) ? -1 : law.startsWith("^{", at) ? 1 : 0;
			if (!place) {
				text += law[at++];
				continue;
			}
			push(0);
			let depth = 1;
			for (at += 2; at < law.length; at++) {
				if (law[at] === '{') depth++;
				if (law[at] === '}' && --depth === 0) break;
				text += law[at];
			}
			at++;
			push(place);
		}
		push(0);
		return pieces;
	}

	// A formula as a line of text, without the marks of what stands below and above the line.
	static plain(law) {
		let line = '';
		for (const { text, place } of this.pieces(law)) line += place > 0 ? "^(" + this.plain(text) + ')' : text;
		return line;
	}


	/////////// Helpers

	// ---- what is asked for ----

	static #part_target(compiled, id) {
		const target = { part: id, plan: null, none: null };
		const part = compiled.simulated.get(id);
		const asked = [];
		for (const element of compiled.part_elements.get(id) || [])
			if (!this.#silent.has(element.kind)) asked.push(element.id);
		const left = Unwired.about(compiled, Blocks.full(compiled.path, id));
		if (asked.length) target.plan = { elements: asked, node: null, groups: [] };
		else if (left && !this.#solved_inside(compiled, id)) target.none = left + " It adds nothing to the equations.";
		else if (compiled.open_parts.includes(id)) target.none = "It has an end that reaches no other part and no ground, so no current can flow through it: it is left out of the equations.";
		else if (part && Parts.is_logic(part)) target.none = "It adds no equation: it is simulated as logic. When an input changes, its output follows after the part's delay, and between two changes there is nothing to solve.";
		else if (Circuit.switched(compiled, id)) target.none = "It adds no equation: it runs as switches. Each of its transistors conducts or not, with a resistance, and that is worked out only when one of them changes.";
		else if (compiled.instances.has(id)) target.none = this.#solved_inside(compiled, id) ? "It is a circuit of its own, whose parts add the equations. Zoom in on it, and each of them can be explained." : "It adds no equation: it is a circuit of its own, and all of it is simulated as logic. When an input changes, its outputs follow after its delays, and between two changes there is nothing to solve.";
		else target.none = "It adds nothing to the equations.";
		return target;
	}

	// Whether anything inside an instance has an equation.
	static #solved_inside({ whole, path }, id) {
		const inside = (path ? path + '.' : '') + id + '.';
		for (const [part, elements] of whole.part_elements)
			if (elements.length && part.startsWith(inside)) return true;
		return false;
	}

	// ---- names ----

	/*
		How the unknowns of an answer are called here: { compiled, nodes, drawn, unknowns }: nodes, Map(node -> its name): this sheet's, or else another one's; drawn, the nodes that are nets; unknowns, [{ name, about }], in the
		answer's order (#unknown).
	*/
	static #names(compiled, answer) {
		const nodes = new Map();
		for (const [node, name] of Circuit.node_texts(compiled.whole)) nodes.set(node, compiled.path ? name + this.#outside : name);
		for (const [node, name] of Circuit.node_texts(compiled)) nodes.set(node, name);
		const names = { compiled: compiled, nodes: nodes, drawn: Circuit.net_nodes(compiled.whole), unknowns: [] };
		for (const unknown of answer.unknowns) names.unknowns.push(this.#unknown(names, unknown));
		return names;
	}

	// An unknown as Engine.unknown describes it: { name, about }: V(OUT) or I(V1), and what that is.
	static #unknown(names, { kind, node, owner, name }) {
		if (node >= 0) return { name: "V(" + this.#node_name(names, node) + ')', about: names.drawn.has(node) ? "the voltage of this net from ground" : "the voltage of a node inside a part's model" };
		if (name === "temperature") return { name: this.#temperature_name(names, owner), about: "how hot its chip is" };
		const whose = this.#here(names.compiled, owner);
		if (kind === 'i') return { name: "I(" + whose + (name ? ", " + name : '') + ')', about: "the current into its first end" };
		if (name === "speed") return { name: "kω(" + whose + ')', about: "how fast it turns, as the voltage that this makes in its winding" };
		return { name: "V(" + whose + ", " + name + ')', about: "the voltage of a node inside it, behind a resistance" };
	}

	// What the temperature of a part's chip is called, by the id of the part's heat (Heat.js): T(Q1).
	static #temperature_name(names, heat) {
		return "T(" + this.#here(names.compiled, heat.slice(0, -Heat.suffix.length)) + ')';
	}

	static #node_name(names, node) {
		return node === 0 ? "ground" : names.nodes.get(node) || String(node);
	}

	// The id of a part or an element as the open sheet has it: without the way to the sheet, or as one of another sheet. What a breadboard adds has ids of its own (Breadboard.parasitic), and is called what it is.
	static #here(compiled, id) {
		if (id.startsWith("contact:")) return "contact of " + id.split(':')[1];
		if (id.startsWith("rail:")) return "metal of the rail";
		if (id.startsWith("strips:")) return "strips side by side";
		if (!compiled.path) return id;
		return id.startsWith(compiled.path + '.') ? id.slice(compiled.path.length + 1) : id + this.#outside;
	}

	/*
		The elements of a part that the answer has, those that say most first: [{ id, place, text }], place in the answer's elements.
	*/
	static #pieces(compiled, answer, part) {
		const full = compiled.path ? compiled.path + '.' + part.id : part.id;
		const pieces = [];
		for (const place of answer.asked) {
			const { id, kind } = answer.elements[place];
			const rank = this.#first.indexOf(kind);
			pieces.push({ id: id, place: place, rank: rank < 0 ? this.#first.length : rank, text: this.#piece_name(id.slice(full.length), kind) });
		}
		pieces.sort((a, b) => a.rank - b.rank || a.place - b.place);
		return pieces;
	}

	// What an element of a part is called there: what its id adds to the part's, and its kind.
	static #piece_name(added, kind) {
		const name = added.replace(/^\./, '');
		if (!name) return this.#capital(this.#kinds[kind]);
		if (kind === "track") return name === '1' ? "From end 1 to the wiper" : "From the wiper to end 3";
		const contact = /^(\d)([COI])$/.exec(name);
		if (contact) return { C: "Contact " + contact[1] + ", closed at rest", O: "Contact " + contact[1] + ", open at rest", I: "Insulation of contact " + contact[1] }[contact[2]];
		if (name === 'L' && kind === "coil") return "Coil";
		if (name === 'W') return "Winding";
		if (name === "ROTOR") return "Rotor";
		if (kind === "heat") return "Heat";
		if (kind === "winding") return "Winding " + name;
		if (name === "VCC" && kind === "resistor") return "What it takes of its supply";
		if (name.endsWith(" read")) return "Input " + name.slice(0, -5);
		if (kind === "driver_input" || kind === "logic_input") return "Input " + name;
		if (kind === "half_bridge" || kind === "logic_output") return "Output " + name;
		return name + ", " + this.#kinds[kind];
	}

	static #capital(text) {
		return text[0].toUpperCase() + text.slice(1);
	}

	// The place in a list of the first one whose key is value, or -1.
	static #place_of(list, key, value) {
		for (let place = 0; place < list.length; place++)
			if (list[place][key] === value) return place;
		return -1;
	}

	// ---- the equations ----

	// The last iteration that was noted: its equations are taken at the solution itself.
	static #last(answer) {
		const { iterations } = answer.solves[answer.solves.length - 1];
		return iterations[iterations.length - 1];
	}

	// The unit of an unknown, as Engine.unknown describes it: only a chip's temperature (Heat.js) is no voltage and no current.
	static #unit({ kind, node, name }) {
		if (node < 0 && name === "temperature") return "celsius";
		return kind === 'v' ? "volt" : "ampere";
	}

	// Whether a chip's temperature is among the unknowns of an answer.
	static #warms({ unknowns }) {
		for (const unknown of unknowns) if (this.#unit(unknown) === "celsius") return true;
		return false;
	}

	// Whether an unknown has an equation of its own, as a branch's current and a chip's temperature have, and not a net's sum of currents.
	static #has_own(unknown) {
		return this.#unit(unknown) !== "volt";
	}

	// The unit of each equation of an answer: a node's is in amperes, a branch's own in volts, unless it says what a current is, and a temperature's own in degrees.
	static #equation_unit(answer, place) {
		const { owner } = answer.unknowns[place];
		const unit = this.#unit(answer.unknowns[place]);
		if (unit === "celsius") return unit;
		if (unit === "volt") return "ampere";
		const at = this.#place_of(answer.elements, "id", owner);
		if (at < 0) return "volt";
		const { state } = this.#last(answer).elements[at].working;
		const own = answer.elements[at].kind;
		return own === "contact" || (own === "switch" && state === "open") || (own === "supply" && state !== "cv") ? "ampere" : "volt";
	}

	// The unit of what stands before something in one unit, where the two together are in another.
	static #factor_unit(whole, unit) {
		if (whole === unit) return "ratio";
		return { ampere: { volt: "siemens", celsius: "ampere_per_kelvin" }, volt: { ampere: "ohm", celsius: "volt_per_kelvin" }, celsius: { volt: "kelvin_per_volt", ampere: "kelvin_per_ampere" } }[whole][unit];
	}

	/*
		What elements add to the equations, by the places of the elements in the answer, together: a row for each equation that they have a part in, in the order of the unknowns, as the block equations has them, with place, the unknown whose equation it is.
	*/
	static #equations(answer, names, elements) {
		const rows_of = new Map();
		for (const [place, { row }] of answer.unknowns.entries()) rows_of.set(row, place);
		const found = new Map();
		const at = (row) => {
			const place = rows_of.get(row);
			if (!found.has(place)) found.set(place, { factors: new Map(), source: 0, comes: 0 });
			return found.get(place);
		};
		const { elements: noted } = this.#last(answer);
		for (const element of elements) {
			for (const [row, column, value] of noted[element].entries) {
				const { factors } = at(row);
				const place = rows_of.get(column);
				factors.set(place, (factors.get(place) || 0) + value);
			}
			for (const [row, value] of noted[element].sources) at(row).source += value;
			for (const [row, value] of answer.flows[element]) at(row).comes += value;
		}
		const rows = [];
		for (const place of [...found.keys()].sort((a, b) => a - b)) {
			const { factors, source, comes } = found.get(place);
			const own = this.#has_own(answer.unknowns[place]);
			const unit = this.#equation_unit(answer, place);
			const terms = [];
			for (const column of [...factors.keys()].sort((a, b) => a - b)) {
				const value = factors.get(column);
				if (value === 0) continue;
				const at_unit = this.#unit(answer.unknowns[column]);
				terms.push({ value: value, unit: this.#factor_unit(unit, at_unit), name: names.unknowns[column].name, at: answer.unknowns[column].value, at_unit: at_unit, place: column });
			}
			const row = { place: place, own: own, of: this.#row_name(names, answer, place), terms: terms, constant: null, right: null, comes: null };
			if (own) row.right = { value: source, unit: unit };
			else {
				if (source !== 0) row.constant = { value: -source, unit: unit };
				row.comes = { value: comes, unit: unit };
			}
			rows.push(row);
		}
		return rows;
	}

	// Whose equation it is: a net's name, or the branch's.
	static #row_name(names, answer, place) {
		const { node, owner, name, kind } = answer.unknowns[place];
		if (node >= 0) return this.#node_name(names, node);
		if (name === "temperature") return this.#temperature_name(names, owner);
		return this.#here(names.compiled, owner) + (name && !(kind === 'v' && name === "speed") ? ", " + name : '');
	}

	// The unknowns of some equations, what they are and what they came to.
	static #legend(answer, names, rows) {
		const used = new Set();
		for (const { place, own, terms } of rows) {
			if (own) used.add(place);
			for (const term of terms) used.add(term.place);
		}
		const legend = [];
		for (const place of [...used].sort((a, b) => a - b)) legend.push({ symbol: names.unknowns[place].name, label: names.unknowns[place].about, value: answer.unknowns[place].value, unit: this.#unit(answer.unknowns[place]) });
		return { kind: "values", caption: "The unknowns in them, solved", rows: legend };
	}

	// The other unknowns in the equation of one, as what is noted of it has them.
	static #beside(answer, own) {
		const { row } = answer.unknowns[own];
		const found = new Set();
		for (const { entries } of this.#last(answer).elements)
			for (const [of, column, value] of entries)
				if (of === row && column !== row && value !== 0) found.add(this.#place_of(answer.unknowns, "row", column));
		return [...found].sort((a, b) => a - b);
	}

	// ---- the solver's steps ----

	static #unknown_column(answer, names, place) {
		return { text: names.unknowns[place].name, unit: this.#unit(answer.unknowns[place]), read: (iteration) => iteration.at[place] };
	}

	// The columns that say how a part got to where it is: what #followed names, or its unknowns.
	static #part_columns(answer, names, place, kind, rows) {
		const columns = [];
		for (const [symbol, key, unit] of this.#followed[kind] || []) {
			const own = unit || (this.#last(answer).elements[place].working.state === "voltage" ? "volt" : "ampere");
			columns.push({ text: symbol, unit: own, read: (iteration) => iteration.elements[place].working[key] ?? null });
		}
		if (columns.length) return { columns: columns, place: place };
		const used = new Set();
		for (const row of rows) {
			used.add(row.place);
			for (const term of row.terms) used.add(term.place);
		}
		for (const unknown of [...used].sort((a, b) => a - b).slice(0, this.#columns)) columns.push(this.#unknown_column(answer, names, unknown));
		return { columns: columns, place: place };
	}

	/*
		The iterations of one solve as a table: what the columns follow, how the part took it, and what moved furthest in the solve after it.
	*/
	static #steps(answer, names, solve, { columns, place }) {
		const { solves, options } = answer;
		const chosen = solve !== null && solves[solve] ? solve : solves.length - 1;
		const { count, iterations, ok } = solves[chosen];
		const blocks = [];
		if (solves.length > 1) {
			const choices = [];
			for (const [index, one] of solves.entries()) choices.push({ value: String(index), text: (index + 1) + ". " + this.#solve_name(solves, index) + ": " + this.#times(one.count, "iteration") + (one.ok ? '' : ", no solution") });
			blocks.push({ kind: "choice", key: "solve", label: this.#times(solves.length, "solve"), value: String(chosen), options: choices });
		}
		if (iterations === null) return blocks.concat({ kind: "text", text: "It took " + this.#times(count, "iteration") + ". They are too many to keep: the first solve and the last ones are here." });
		const head = [{ text: '', unit: "count" }];
		for (const { text, unit } of columns) head.push({ text: text, unit: unit });
		let curved = false;
		for (const { elements } of iterations)
			if (place >= 0 && (elements[place].held || elements[place].open)) curved = true;
		if (curved) head.push({ text: place >= 0 && answer.elements[place].kind === "supply" ? "Its limits" : "Its curve", unit: null });
		head.push({ text: "Then moves most", unit: null }, { text: "It may by", unit: null });
		const rows = [];
		for (const [index, iteration] of iterations.entries()) {
			const cells = [index + 1];
			for (const { read } of columns) cells.push(read(iteration));
			if (curved) cells.push(this.#taken(iteration.elements[place], answer.elements[place].kind));
			const { moved } = iteration;
			if (moved === null) cells.push(index === iterations.length - 1 && ok ? "nothing: this is the solution" : '–', null);
			else {
				const unit = this.#unit(moved.of);
				cells.push(this.#unknown(names, moved.of).name + " by " + Units.format(moved.by, unit), { value: moved.allowed, unit: unit });
			}
			rows.push({ cells: cells, note: moved === null && index === iterations.length - 1 && ok });
		}
		blocks.push({ kind: "table", caption: this.#times(count, "iteration") + (iterations.length < count ? ", the last " + iterations.length + " of them" : ''), head: head, rows: rows });
		blocks.push({ kind: "text", text: ok ? "It is done when a solve moves nothing by more than it may, " + this.#allowance(answer) + ", and every current is what its straight line said." : "It found no solution this way, so it tried another." });
		if (answer.beside) blocks.push({ kind: "text", text: "The run itself left something out here, as this circuit's settings let it: what is at rest, or a transistor that hardly moved. For this explanation everything was solved, so its numbers can differ from the run's by what the tolerances allow." });
		return blocks;
	}

	// How far an unknown may move in a solve that counts as the last, in words.
	static #allowance(answer) {
		const { reltol, vntol, abstol } = answer.options;
		return Units.format(reltol * 100, "percent") + " of its size and " + Units.format(vntol, "volt") + (this.#warms(answer) ? ", " + Units.format(vntol, "celsius") : '') + " or " + Units.format(abstol, "ampere");
	}

	// How a part took what the solve before had for it: a curve its voltages, a supply its limits.
	static #taken({ working, held, open }, kind) {
		if (kind === "supply") return open ? "changes over" : "stays so";
		if (working.asked === null) return kind === "mosfet" || kind === "bsim4" ? "starts at its threshold" : "starts at its knee";
		if (held) {
			const asked = kind === "diode" ? [["V_{J}", working.asked, working.voltage]] : kind === "bjt" ? [["V_{BE}", working.asked[0], working.vbe], ["V_{BC}", working.asked[1], working.vbc]] : [["V_{GS}", working.asked.vgs, working.vgs], ["V_{DS}", working.asked.vds, working.vds]];
			for (const [symbol, wanted, value] of asked)
				if (wanted !== value) return symbol + " held back from " + Units.format(wanted, "volt");
			return "held back";
		}
		return open ? "not on the line yet" : "on the line";
	}

	static #solve_name(solves, index) {
		const { shunt, factor, warming } = solves[index];
		if (shunt > 0) return "With " + Units.format(shunt, "siemens") + " from each net to ground";
		if (factor < 1) return "With its sources at " + Units.format(factor * 100, "percent");
		if (warming !== null) return warming === Infinity ? "With its parts as warm as their power makes them" : "With its parts on their way there";
		return index === 0 ? "The circuit as it is" : "The circuit as it is, again";
	}

	static #times(count, word) {
		return count + ' ' + word + (count === 1 ? '' : 's');
	}

	// ---- the whole circuit ----

	// Every equation of a small circuit. elements: the places of those whose entries are marked; own: the row that is marked as a whole, or null.
	static #matrix(answer, names, elements, own) {
		const { whole, size, unknowns } = answer;
		if (!whole) return [{ kind: "text", text: "It has " + size + ". They are shown here for a circuit of up to " + SolveNotes.most_unknowns + '.' }];
		if (!size) return [{ kind: "text", text: "It has none: nothing in it has a voltage or a current that is not known." }];
		const { cells, rhs, elements: noted } = this.#last(answer);
		const block = { kind: "matrix", names: [], rows: [], cells: [], right: [], marked: [] };
		for (const place of unknowns.keys()) {
			const unit = this.#equation_unit(answer, place);
			block.names.push({ name: names.unknowns[place].name, value: unknowns[place].value, unit: this.#unit(unknowns[place]) });
			block.rows.push({ own: this.#has_own(unknowns[place]), of: this.#row_name(names, answer, place) });
			block.right.push({ value: rhs[place], unit: unit, from: [] });
			for (let column = 0; column < size; column++) {
				block.cells.push({ value: cells[place * size + column], unit: this.#factor_unit(unit, this.#unit(unknowns[column])), from: [] });
				block.marked.push(place === own);
			}
		}
		for (const [place, { entries, sources }] of noted.entries()) {
			const name = this.#here(names.compiled, answer.elements[place].id);
			for (const [row, column, value] of entries) {
				block.cells[row * size + column].from.push({ name: name, value: value });
				if (elements.includes(place)) block.marked[row * size + column] = true;
			}
			for (const [row, value] of sources) block.right[row].from.push({ name: name, value: value });
		}
		return [block];
	}

	// ---- what stands behind each heading's ⓘ ----

	static #info(key, answer) {
		const { options, start } = answer;
		const warms = this.#warms(answer);
		const text = {
			doing: "The law that it follows at this moment, with the numbers that the solver used in it. A part with a curve has several, one for each region it can work in, and changes over by itself.",
			meets: "What flows into a net flows out of it again: the currents add up to 0 (Kirchhoff's current law). A minus sign is a current that comes out of the part. What is left of the sum is as much as the solver allows itself: " + Units.format(options.reltol * 100, "percent") + " of the currents and " + Units.format(options.abstol, "ampere") + '.',
			adds: "The solver has one equation for each net: all currents that leave it add up to 0. Each part adds its own terms to those of the nets that it is on. A number without an unknown is a current that is known already: a source's, or where a curve's straight line would begin, I − G · V. Where a current does not follow from voltages, as an ideal source's, it is one more unknown, and the part brings one more equation." + (warms ? " So is the temperature of a chip that its own power warms up." : '') + " Ground is 0 V by definition, so it has neither. This is modified nodal analysis (C.-W. Ho, A. E. Ruehli and P. A. Brennan, 1975), which SPICE uses too.",
			steps: "A curve cannot be solved in one go. The solver puts a straight line in its place, the one that touches it at the last voltage, solves that, goes where it leads, and does so again until nothing moves any more: Newton and Raphson's method. A junction's curve is so steep that a step along its line may go much too far, so it is held back." + (start ? " Where that does not get there, it first solves an easier circuit, with conductances to ground or with smaller sources, and goes on from there." : '') + (start && warms ? " A part that its own power warms up is at the circuit's temperature first, and warms up once all else is solved." : ''),
			all: "One row for each equation, one column for each unknown, and what the terms add up to at the right. The solver takes it apart (LU factorization) and gets every unknown at once. What this part or net has in it is marked. Choose a number to see which parts put it there."
		}[key];
		const label = { doing: "what it does", meets: "the currents of a net", adds: "the equations", steps: "how it is solved", all: "all equations" }[key];
		return { key: "explain." + key, label: label, text: text };
	}

	// ---- what each kind of element does ----

	static #row(symbol, label, value, unit) {
		return { symbol: symbol, label: label, value: value, unit: unit };
	}

	// What an element does: { state, text, laws, rows }. working: what it told of its last iteration; reading: what it measures.
	static #told(kind, working, reading, answer, names) {
		const row = this.#row;
		const across = row('V', "voltage across it", reading.voltage, "volt");
		const through = row('I', "current through it", reading.current, "ampere");
		if (kind === "resistor") return {
			state: "It follows Ohm's law.", text: "Its current is the voltage across it over its resistance. To the solver it is a conductance, G, between its two nets.", laws: ["I = V / R = G · V"],
			rows: [across, row('R', "its resistance", working.resistance, "ohm"), row('G', "its conductance, 1 / R", working.conductance, "siemens"), through]
		};
		if (kind === "track") return {
			state: "It follows Ohm's law.", text: "Its current is an unknown of its own, and this is its equation. So its resistance may be 0.", laws: ["V − R · I = 0"],
			rows: [across, row('R', "its resistance", working.resistance, "ohm"), through]
		};
		if (kind === "capacitor") return this.#capacitor(working);
		if (kind === "inductor") return this.#inductor(working, across, names);
		if (kind === "source") return this.#source(working, across, through);
		if (kind === "supply") return this.#supply(working, across, through);
		if (kind === "switch") return working.state === "closed" ? { state: "It is closed.", text: "There is no voltage across it, whatever its current is: an ideal switch.", laws: ["V = 0"], rows: [across, through] } : { state: "It is open.", text: "No current flows, whatever the voltage across it is: an ideal switch.", laws: ["I = 0"], rows: [across, through] };
		if (kind === "contact") return {
			state: working.state === "closed" ? "It is closed." : "It is open.", text: working.state === "closed" ? "Its two metals touch, with a small resistance where they do." : "Only its insulation is left between its two ends.", laws: ["I = V / R"],
			rows: [across, row('R', working.state === "closed" ? "the contact's resistance" : "the insulation's resistance", working.resistance, "ohm"), through]
		};
		if (kind === "coil") return this.#coil(working, across, through);
		if (kind === "hold") return {
			state: working.state === "holds" ? "It holds the start." : "It does nothing now.", text: working.state === "holds" ? "While the start is solved it ties two nodes together, so that a circuit with a memory starts in one state and not in between." : "It only helps to solve the start, and is gone after that.", laws: [],
			rows: [across, row('G', "how hard it holds them", working.conductance, "siemens")]
		};
		if (kind === "diode") return this.#diode(working, across, reading, answer);
		if (kind === "controlled") return this.#controlled(working, across, through);
		if (kind === "behavioral") return this.#behavioral(working, across, through, names);
		if (kind === "bjt") return this.#bjt(working);
		if (kind === "mosfet") return this.#mosfet(working);
		if (kind === "bsim4") return this.#chip_transistor(working, reading);
		if (kind === "winding") return this.#winding(working, across, through, answer);
		if (kind === "rotor") return this.#rotor(working, answer);
		if (kind === "line") return {
			state: working.state === "steady" ? "It is at rest." : "It carries waves both ways.",
			text: working.state === "steady" ? "At rest it is two wires without resistance." : "What arrives at each end left the other one a delay before, so it is known. To the circuit each end is a resistance, Z0, in series with that voltage.",
			laws: working.state === "steady" ? ["V_{1} = V_{2}", "I_{1} = −I_{2}"] : ["V_{1}(t) − Z_{0} · I_{1}(t) = V_{2}(t − T) + Z_{0} · I_{2}(t − T)", "V_{2}(t) − Z_{0} · I_{2}(t) = V_{1}(t − T) + Z_{0} · I_{1}(t − T)"],
			rows: [row("Z_{0}", "its characteristic impedance", working.impedance, "ohm"), row('T', "its delay", working.delay, "second"), row("V_{1}", "voltage at its first end", reading.voltage, "volt"), row("I_{1}", "current into its first end", reading.current, "ampere")]
		};
		if (kind === "driver_input") return {
			state: working.state === "high" ? "It reads high." : "It reads low.", text: "It changes over in the middle between the two voltages that its datasheet gives for low and high.", laws: [],
			rows: [row('V', "voltage at it", working.voltage, "volt"), row("V_{IL}", "low up to here", working.low, "volt"), row("V_{IH}", "high from here on", working.high, "volt"), row('I', "current into it", working.current, "ampere")]
		};
		if (kind === "half_bridge") return this.#half_bridge(working);
		if (kind === "heat") return this.#heat(working, answer);
		if (kind === "logic_input") return this.#logic_input(working, reading);
		return this.#logic_output(working, reading);
	}

	// How the solver gets a rate from amounts, as a formula (Engine.integrate): of a charge or a flux, by its symbol and its rate's.
	static #formula({ rule }, amount, rate) {
		if (rule === "euler") return rate + " = (" + amount + " − " + amount + "_{1}) / h";
		if (rule === "gear") return rate + " = (2h + h_{1}) / (h · (h + h_{1})) · (" + amount + " − " + amount + "_{1}) − h / (h_{1} · (h + h_{1})) · (" + amount + "_{1} − " + amount + "_{2})";
		return rate + " = 2 · (" + amount + " − " + amount + "_{1}) / h − " + rate + "_{1}";
	}

	static #rule_name({ rule }) {
		return { euler: "backward Euler's formula", gear: "Gear's formula", trapezoidal: "the trapezoidal rule" }[rule];
	}

	// The numbers in that formula.
	static #history({ rule, step, before, before_rate, earlier, step_before }, [amount, unit], [rate, rate_unit]) {
		const rows = [this.#row('h', "the time step", step, "second"), this.#row(amount + "_{1}", amount + " at the time point before", before, unit)];
		if (rule === "gear") rows.push(this.#row(amount + "_{2}", amount + " one point before that", earlier, unit), this.#row("h_{1}", "the step before this one", step_before, "second"));
		if (rule === "trapezoidal") rows.push(this.#row(rate + "_{1}", rate + " at the time point before", before_rate, rate_unit));
		return rows;
	}

	// Whether something that is x now, and changes by a rate, grows: goes away from 0.
	static #grows(x, rate) {
		return x === 0 || (rate > 0) === (x > 0);
	}

	static #capacitor({ state, capacitance, voltage, charge, current, conductance }) {
		const row = this.#row;
		const rows = [row('V', "voltage across it", voltage, "volt"), row('C', "its capacitance", capacitance, "farad"), row('Q', "its charge", charge.amount, "coulomb")];
		if (state === "steady") return { state: "It is at rest.", text: "Nothing changes any more, so its charge stays and no current flows.", laws: ["Q = C · V", "I = dQ / dt = 0"], rows: rows };
		return {
			state: current === 0 ? "Its charge stays." : this.#grows(voltage, current) ? "It charges." : "It discharges.",
			text: "Its current is how fast its charge changes. The solver gets that from the charge at the time point before, by " + this.#rule_name(charge) + ". So to the solver it is a conductance, G, with a known current beside it.",
			laws: ["Q = C · V", this.#formula(charge, 'Q', 'I')],
			rows: rows.concat(this.#history(charge, ['Q', "coulomb"], ['I', "ampere"]), row('I', "current through it", current, "ampere"), row('G', "how its current follows its voltage", conductance, "siemens"))
		};
	}

	static #inductor({ state, inductance, current, flux, resistance, shared, turns, leader }, across, names) {
		const row = this.#row;
		const rows = [row('I', "current through it", current, "ampere"), row('L', "its inductance", inductance, "henry"), row('Φ', "its flux linkage", flux.amount, "volt_second")];
		let own = "Φ = L · I";
		for (const [index, { id, inductance: mutual, current: other }] of shared.entries()) {
			const [m, i] = ["M_{" + (index + 1) + '}', "I_{" + (index + 1) + '}'];
			own += " + " + m + " · " + i;
			const beside = this.#here(names.compiled, id);
			rows.push(row(m, "what it shares with " + beside, mutual, "henry"), row(i, "current through " + beside, other, "ampere"));
		}
		if (state === "follows") return {
			state: "It has the same flux as " + this.#here(names.compiled, leader) + '.', text: "All of one flux goes through the turns of both, so its voltage is the other one's times how many more turns it has.", laws: [own, "V = n · V(" + this.#here(names.compiled, leader) + ')'],
			rows: rows.concat(row('n', "its turns over the other one's", turns, "ratio"), across)
		};
		if (state === "steady") return { state: "It is at rest.", text: "Its current changes no more, so there is no voltage across it: a wire.", laws: [own, "V = dΦ / dt = 0"], rows: rows };
		return {
			state: flux.rate === 0 ? "Its flux stays." : this.#grows(flux.amount, flux.rate) ? "Its flux builds up." : "Its flux goes down.",
			text: "Its voltage is how fast its flux changes. The solver gets that from the flux at the time point before, by " + this.#rule_name(flux) + ". So to the solver it is a resistance, R, with a known voltage in series.",
			laws: [own, this.#formula(flux, 'Φ', 'V')],
			rows: rows.concat(this.#history(flux, ['Φ', "volt_second"], ['V', "volt"]), row('V', "voltage across it", flux.rate, "volt"), row('R', "how its voltage follows its current", resistance, "ohm"))
		};
	}

	static #source({ state, shape, value, resistance }, across, through) {
		const row = this.#row;
		const when = shape === "dc" ? "It is the same at every moment" : "It is what its waveform has at this moment";
		if (state === "current") return { state: "It drives a current.", text: when + ", whatever voltage that takes: an ideal current source.", laws: ["I = I_{0}"], rows: [row("I_{0}", "what it is set to now", value, "ampere"), through, across] };
		if (resistance === null) return {
			state: "It holds a voltage.", text: when + ", whatever current that takes: an ideal voltage source. Its current does not follow from its voltage, so it is an unknown of its own.", laws: ["V = E"],
			rows: [row('E', "what it is set to now", value, "volt"), across, row('I', "current into its + end", through.value, "ampere")]
		};
		return {
			state: "It holds a voltage behind its resistance.", text: when + ", less what its own resistance loses at the current it gives.", laws: ["V = E + R · I"],
			rows: [row('E', "what it is set to now", value, "volt"), row('R', "its own resistance", resistance, "ohm"), row('I', "current into its + end", through.value, "ampere"), across]
		};
	}

	static #supply({ state, voltage, current }, across, through) {
		const row = this.#row;
		const rows = [row("V_{set}", "the voltage it is set to", voltage, "volt"), row("I_{limit}", "its current limit", current, "ampere"), across, row('I', "current into its + end", through.value, "ampere")];
		if (state === "cv") return { state: "It holds its voltage.", text: "The circuit takes less than its current limit: constant voltage.", laws: ["V = V_{set}"], rows: rows };
		if (state === "cc") return { state: "It holds its current.", text: "The circuit would take more than its limit, so it gives just that, and its voltage is what the circuit leaves: constant current.", laws: ["I = −I_{limit}"], rows: rows };
		return { state: "It gives nothing.", text: "The circuit holds it above the voltage it is set to. It only gives current and takes none.", laws: ["I = 0"], rows: rows };
	}

	static #coil({ state, winding, inductance, flux, resistance, operate, release }, across, through) {
		const row = this.#row;
		const rows = [across, row('R', "its wire's resistance", winding, "ohm"), through, row('L', "its inductance, with its armature where it is", inductance, "henry"), row('Φ', "its flux linkage", flux.amount, "volt_second"), row("dΦ / dt", "how fast that changes", flux.rate, "volt")];
		if (flux.rule !== "rest") rows.push(...this.#history(flux, ['Φ', "volt_second"], ["(dΦ / dt)", "volt"]), row("R_{L}", "how that voltage follows its current", resistance, "ohm"));
		return {
			state: state === "operated" ? "Its armature has pulled in." : "Its armature is at rest.", text: "It is its wire's resistance in series with an inductance. Its armature moves at two currents, one to pull in and a smaller one to let go.", laws: ["V = R · I + dΦ / dt", "Φ = L · I"],
			rows: rows.concat(row("I_{on}", "it pulls in from here on", operate, "ampere"), row("I_{off}", "it lets go down here", release, "ampere"))
		};
	}

	static #diode(working, across, reading, { options }) {
		const row = this.#row;
		const { state, voltage, steady, slope, current, conductance, saturation, ideality, thermal, series, knee, breakdown, capacitance, charge } = working;
		const exponential = "I_{S} · (e^{V_{J} / (N · V_{T})} − 1)";
		const leak = " + GMIN · V_{J}";
		const told = {
			exponential: {
				state: voltage > 3 * ideality * thermal ? "It is forward biased." : "It hardly conducts.",
				text: voltage > 3 * ideality * thermal ? "Its current grows with its voltage as an exponential function does: where it is now, tenfold for every " + Units.format(Math.LN10 * steady / slope, "volt", 3) + " more, which is ln 10 · I / G." + (knee ? " Past the current I_{KF} it takes twice as much." : '') : "Its voltage is still too small for much of a current: this is the foot of its exponential curve.",
				laws: knee ? ["I_{X} = " + exponential, "I = I_{X} / (1 + √(I_{X} / I_{KF}))" + leak] : ["I = " + exponential + leak]
			},
			reverse: { state: "It is reverse biased.", text: "It blocks: only its saturation current flows, backwards.", laws: ["I = −I_{S} · (1 + (3 · N · V_{T} / (e · V_{J}))^{3})" + leak] },
			breakdown: { state: "It breaks down.", text: "Its voltage backwards is past its breakdown voltage, and its current grows as steeply as it does forwards.", laws: ["I = −I_{S} · e^{−(V_{B} + V_{J}) / (N · V_{T})}" + leak] }
		}[state];
		const rows = [row("V_{J}", "voltage across its junction", voltage, "volt"), row("I_{S}", "its saturation current, at its temperature", saturation, "ampere"), row('N', "its emission coefficient, 1 for an ideal junction", ideality, "ratio"), row("V_{T}", "the thermal voltage, k · T / q", thermal, "volt")];
		if (knee && state === "exponential") rows.push(row("I_{KF}", "where its curve bends", knee, "ampere"));
		if (state === "breakdown") rows.push(row("V_{B}", "its breakdown voltage in the law", breakdown, "volt"));
		rows.push(row("GMIN", "a tiny conductance that SPICE puts across every junction", options.gmin, "siemens"), row('I', "current through its junction", steady, "ampere"), row('G', "how steep its curve is there", slope, "siemens"));
		if (charge.rule !== "rest") rows.push(row('C', "its capacitance there", capacitance, "farad"), row("dQ / dt", "what charges that, beside its current", charge.rate, "ampere"), row("I_{all}", "both currents together", current, "ampere"), row("G_{all}", "how both follow its voltage", conductance, "siemens"));
		if (series > 0) rows.push(row("R_{S}", "the resistance in series with its junction", series, "ohm"), row('V', "voltage across all of it", reading.voltage, "volt"));
		return Object.assign(told, { rows: rows });
	}

	static #controlled({ state, input, gain, control, value }, across, through) {
		const row = this.#row;
		if (state === "ideal") return {
			state: "It makes its two inputs equal.", text: "Its gain has no limit, so its output takes whatever voltage keeps its inputs equal, by way of the parts that lead back from it. Its own equation says just that.", laws: ["V_{+} − V_{−} = 0"],
			rows: [row("V_{+} − V_{−}", "voltage between its inputs", control, "volt"), row("V_{out}", "voltage at its output", across.value, "volt"), row('I', "current into its output", through.value, "ampere")]
		};
		const [out, of] = [state === "voltage" ? "volt" : "ampere", input === "voltage" ? "volt" : "ampere"];
		const [symbol, driver] = [state === "voltage" ? 'V' : 'I', input === "voltage" ? "V_{in}" : "I_{in}"];
		const unit = out === of ? "ratio" : out === "ampere" ? "siemens" : "ohm";
		return {
			state: "It follows its input.", text: "Its output is its input times a number. Its input takes nothing from the circuit.", laws: [symbol + " = A · " + driver],
			rows: [row(driver, input === "voltage" ? "voltage at its input" : "current through its input", control, of), row('A', "its gain", gain, unit), row(symbol, "its output", value, out)].concat(state === "voltage" ? [row('I', "current into its output", through.value, "ampere")] : [across])
		};
	}

	static #behavioral({ state, value, inputs }, across, through, names) {
		const row = this.#row;
		const [unit, symbol] = state === "voltage" ? ["volt", 'V'] : ["ampere", 'I'];
		const rows = [row(symbol, "what its expression gives", value, unit)];
		for (const { node, element, temperature, value: at, slope } of inputs) {
			const [name, own] = temperature ? [element === null ? 'T' : this.#temperature_name(names, element), "celsius"] : node !== null ? ["V(" + this.#node_name(names, node) + ')', "volt"] : ["I(" + this.#here(names.compiled, element) + ')', "ampere"];
			rows.push(row(name, temperature ? "how hot its chip is" : "an input of it", at, own));
			// The circuit's own temperature is given, so nothing asks how it follows that.
			if (!temperature || element !== null) rows.push(row('d' + symbol + " / d" + name, "how it follows that", slope, this.#factor_unit(unit, own)));
		}
		return {
			state: "It follows its expression.", text: "The solver takes what the expression gives at the last voltages and how it changes with each of its inputs: straight lines in place of a curve.", laws: [symbol + " = f(…)"],
			rows: rows.concat(state === "voltage" ? [row('I', "current into its first end", through.value, "ampere")] : [across])
		};
	}

	static #bjt({ state, type, vbe, vbc, collector, base, to_emitter, to_collector, forward, reverse, share, saturation, thermal, nf, nr, beta_f, beta_r, gm, go, gpi }) {
		const row = this.#row;
		const told = {
			active: ["It is in its active region.", "Its base-emitter junction conducts and its base-collector junction does not. Its collector takes many times the current of its base, almost whatever its own voltage is: it amplifies."],
			saturated: ["It is saturated.", "Both of its junctions conduct. More current into its base hardly gives more at its collector: the circuit around it limits that. It is a closed switch."],
			off: ["It is off.", "Neither of its junctions conducts. Only currents of less than a nanoampere are left: it is an open switch."],
			reversed: ["It works backwards.", "Its base-collector junction conducts and its base-emitter junction does not: collector and emitter have changed places, with a much smaller gain."]
		}[state];
		const rows = [
			row("V_{BE}", "voltage from base to emitter", vbe, "volt"), row("V_{BC}", "voltage from base to collector", vbc, "volt"), row("I_{S}", "its saturation current, at its temperature", saturation, "ampere"), row("V_{T}", "the thermal voltage, k · T / q", thermal, "volt"),
			row("N_{F}", "its emission coefficient, 1 for an ideal junction", nf, "ratio"), row("N_{R}", "the same for its base-collector junction", nr, "ratio"), row("I_{F}", "what its base-emitter voltage drives", forward, "ampere"), row("I_{R}", "what its base-collector voltage drives", reverse, "ampere"), row("q_{B}", "its base's charge, 1 at rest", share, "ratio"),
			row("I_{BE}", "base current into its emitter's junction", to_emitter, "ampere"), row("I_{BC}", "base current into its collector's junction", to_collector, "ampere"), row("I_{C}", "current into its collector", collector, "ampere"), row("I_{B}", "current into its base", base, "ampere")
		];
		if (state === "active" || state === "saturated") rows.push(row("I_{C} / I_{B}", "its gain now: one over the other", collector / base, "ratio"));
		rows.push(row("β_{F}", "an ideal one's gain, by its model", beta_f, "ratio"), row("g_{m}", "how its collector's current follows V_{BE}", gm, "siemens"), row("g_{π}", "how its base's current follows V_{BE}", gpi, "siemens"), row("g_{o}", "how its collector's current follows V_{CE}", go, "siemens"));
		if (state === "reversed") rows.push(row("β_{R}", "an ideal one's gain backwards, by its model", beta_r, "ratio"));
		const drives = (current, voltage, ideality) => voltage >= -3 * ideality * thermal ? current + " = I_{S} · (e^{" + (current === "I_{F}" ? "V_{BE} / (N_{F}" : "V_{BC} / (N_{R}") + " · V_{T})} − 1)" : current + " = −I_{S} · (1 + (3 · " + (current === "I_{F}" ? "N_{F} · V_{T} / (e · V_{BE}" : "N_{R} · V_{T} / (e · V_{BC}") + "))^{3})";
		return {
			state: told[0], text: told[1] + (type === "pnp" ? " It is a PNP: every voltage and current here is counted the other way round." : ''),
			laws: [drives("I_{F}", vbe, nf), drives("I_{R}", vbc, nr), "I_{C} = (I_{F} − I_{R}) / q_{B} − I_{BC}", "I_{B} = I_{BE} + I_{BC}"], rows: rows
		};
	}

	static #mosfet({ state, type, reversed, gate, across, threshold, overdrive, beta, lambda, channel, gm, gds }) {
		const row = this.#row;
		const told = {
			off: ["It is off.", "Its gate is below its threshold, so there is no channel between drain and source.", ["I_{D} = 0"]],
			linear: ["It is on, in its linear region.", "Its gate is above its threshold, and its drain-source voltage is less than what the gate has above it. Its channel is open from end to end: it is a resistance that the gate sets.", ["I_{D} = β · (1 + λ · V_{DS}) · (V_{GS} − V_{TH} − V_{DS} / 2) · V_{DS}"]],
			saturated: ["It is on, and saturated.", "Its gate is above its threshold, and its drain-source voltage is more than what the gate has above it. Its channel ends before the drain, so its current hardly follows its drain's voltage: the gate sets it.", ["I_{D} = β / 2 · (1 + λ · V_{DS}) · (V_{GS} − V_{TH})^{2}"]]
		}[state];
		const rows = [
			row("V_{GS}", "voltage from gate to source", gate, "volt"), row("V_{TH}", "its threshold", threshold, "volt"), row("V_{GS} − V_{TH}", "what the gate has above it", overdrive, "volt"), row("V_{DS}", "voltage from drain to source", across, "volt"),
			row('β', "how well its channel conducts", beta, "ampere_per_volt_squared"), row('λ', "how its current grows with V_{DS}", lambda, "per_volt"), row("I_{D}", "current through its channel", channel, "ampere")
		];
		if (state !== "off") rows.push(row("g_{m}", "how that follows V_{GS}", gm, "siemens"), row("g_{DS}", "how that follows V_{DS}", gds, "siemens"));
		return {
			state: told[0], text: told[1] + (type === "pmos" ? " It is a P-channel: every voltage and current here is counted the other way round." : '') + (reversed ? " Its drain and source have changed places, as the current goes backwards." : ''),
			laws: told[2], rows: rows
		};
	}

	/*
		A transistor inside a chip (Bsim4Model.js). BSIM4 has one law for all of its regions, and what it has in its middle is shown whole, G; what it multiplies that with, a dozen corrections, is one number, F.
	*/
	static #chip_transistor({ state, type, reversed, gate, across, bulk, threshold, overdrive, ideality, thermal, driven, saturation, counted, fastest, thinning, beta, conductance, rest, channel, gm, gds, gmbs }, reading) {
		const row = this.#row;
		const carriers = type === "PMOS" ? "holes" : "electrons";
		const told = {
			below: ["Its gate is below its threshold.", "There is no channel between its drain and its source. But some " + carriers + " still have the energy to get across, so it is never quite off: each S less at its gate leaves a tenth of the current. A chip has millions of transistors, and what they leak together adds up."],
			linear: ["It is on, in its linear region.", "Its gate is above its threshold, and its drain-source voltage is less than V_{DSAT}. Its channel is open from end to end: it is a resistance that the gate sets."],
			saturated: ["It is on, and saturated.", "Its gate is above its threshold, and its drain-source voltage is more than V_{DSAT}. From there on its current hardly follows its drain's voltage, and the gate sets it: its channel ends before the drain, or, in a short one, its " + carriers + " already go as fast as they can."]
		}[state];
		const rows = [
			row("V_{GS}", "voltage from gate to source, behind the resistance of its source", gate, "volt"), row("V_{TH}", "its threshold, at the voltages of its body and its drain", threshold, "volt"), row("V_{GS} − V_{TH}", "what the gate has above it, less what drops in the gate itself, 0.1 mV at most", overdrive, "volt"), row("V_{T}", "the thermal voltage, k · T / q", thermal, "volt")
		];
		if (state === "below") rows.push(row('n', "how much of its gate's voltage counts: 1 of n, the body has the rest", ideality, "ratio"), row('S', "what its gate needs for ten times the current, ln 10 · n · V_{T}", Math.LN10 * ideality * thermal, "volt"));
		rows.push(
			row("V_{GT}", "what counts of V_{GS} − V_{TH}: below the threshold it fades out and is never 0", driven, "volt"), row("V_{DS}", "voltage from drain to source, between their resistances", across, "volt"), row("V_{DSAT}", "where its current saturates", saturation, "volt"),
			row("V_{X}", "what counts of V_{DS}: V_{DSAT} at most", counted, "volt"), row("V_{C}", "the voltage along its channel at which its " + carriers + " reach their top speed, E_{SAT} · L", fastest, "volt"), row('A', "how much more its channel thins out towards the drain by its body, 1 for not at all", thinning, "ratio"),
			row('β', "how well its channel conducts, for its width and length", beta, "ampere_per_volt_squared"), row('G', "the conductance of its channel", conductance, "siemens"), row('F', "all that BSIM4 corrects that by: the resistance of its ends, and the drain's pull on a short channel", rest, "ratio"),
			row("I_{D}", "current through its channel", channel, "ampere"), row("g_{m}", "how that follows V_{GS}", gm, "siemens"), row("g_{DS}", "how that follows V_{DS}", gds, "siemens"), row("V_{BS}", "voltage from its body to its source", bulk, "volt"), row("g_{MB}", "how I_{D} follows V_{BS}", gmbs, "siemens"),
			row("I_{G}", "current into its gate, which charges it", reading.second, "ampere")
		);
		return {
			state: told[0], text: told[1] + (type === "PMOS" ? " It is a P-channel: every voltage and current here but I_{G} is counted the other way round." : '') + (reversed ? " Its drain and source have changed places, as the current goes backwards." : ''),
			laws: ["G = β · V_{GT} · (1 − A · V_{X} / (2 · (V_{GT} + 2 · V_{T}))) / (1 + V_{X} / V_{C})", "I_{D} = F · G · V_{X}"], rows: rows
		};
	}

	static #winding({ winding, inductance, flux, constant, share, speed, back }, across, through, { options }) {
		const row = this.#row;
		const stepper = share !== 1;
		const rows = [across, row('R', "its wire's resistance", winding, "ohm"), through, row('L', "its inductance", inductance, "henry"), row('Φ', "its flux linkage", flux.amount, "volt_second"), row("dΦ / dt", "how fast that changes", flux.rate, "volt"), row("kω", "how fast the shaft turns, times the motor's constant", speed, "volt")];
		if (stepper) rows.push(row('s', "how much of that this winding has at the shaft's angle", share, "ratio"));
		rows.push(row('E', "the voltage that its turning makes in it", back, "volt"), row('k', "the motor's constant, in V·s for each radian", constant, "volt_second"));
		return {
			state: Math.abs(speed) < options.vntol ? "Its shaft stands." : "Its shaft turns.", text: "It is a resistance and an inductance in series with the voltage that the turning shaft makes in it, against the current that turns it.", laws: ["V = R · I + dΦ / dt + E", "Φ = L · I", stepper ? "E = s · kω" : "E = kω"], rows: rows
		};
	}

	// A speed of less than VNTOL is what the solver leaves of none.
	static #rotor({ state, constant, speed, angle, capacitance, momentum, torque, friction }, { options }) {
		const row = this.#row;
		if (state === "stands") return {
			state: "It stands.", text: "What the current turns it with is less than what holds it, or just nothing.", laws: ["kω = 0"],
			rows: [row("T / k", "the torque of the currents and its load, as a current", torque, "ampere"), row("T_{F} / k", "the most its friction can hold, as a current", friction, "ampere"), row('k', "its constant, in V·s for each radian", constant, "volt_second")]
		};
		return {
			state: Math.abs(speed) < options.vntol ? "It stands." : state === "forwards" ? "It turns forwards." : "It turns backwards.", text: "The solver looks for kω, its speed times its constant, which is in volts, and its equation is its torques over that constant, in amperes. So a rotor is solved as a capacitor of J / k², which the current that turns it charges.", laws: ["(J / k^{2}) · d(kω) / dt = T / k − T_{F} / k"],
			rows: [row("kω", "its speed times its constant", speed, "volt"), row('k', "its constant, in V·s for each radian", constant, "volt_second"), row("J / k^{2}", "its inertia, as a capacitance", capacitance, "farad"), row("(J / k^{2}) · d(kω) / dt", "what speeds it up, as a current", momentum.rate, "ampere"), row("T / k", "the torque of the currents and its load, as a current", torque, "ampere"), row("T_{F} / k", "its friction, as a current", friction, "ampere"), row('θ', "how far it has turned", angle * 180 / Math.PI, "degree")]
		};
	}

	static #half_bridge({ state, voltage, supply, source, sink, over, under, current }) {
		const row = this.#row;
		const told = {
			high: ["It is high.", "Its upper transistor joins it to the supply."], low: ["It is low.", "Its lower transistor joins it to ground."], off: ["It is off.", "Neither of its transistors conducts. Only its two diodes are left, which take over a coil's current."]
		}[state];
		return {
			state: told[0], text: told[1] + " Each of the four ways loses a voltage at its current, by the datasheet's numbers.", laws: ["I = I_{down} + I_{over} − I_{up} − I_{under}"],
			rows: [row('V', "voltage at it", voltage, "volt"), row("V_{S}", "voltage of its supply", supply, "volt"), row("I_{up}", "through its upper transistor, from the supply", source, "ampere"), row("I_{down}", "through its lower transistor, to ground", sink, "ampere"), row("I_{over}", "through the diode to the supply", over, "ampere"), row("I_{under}", "through the diode from ground", under, "ampere"), row('I', "current into it", current, "ampere")]
		};
	}

	static #heat({ state, temperature, ambient, power, resistance, share, carried, before }, { options }) {
		const row = this.#row;
		const rows = [row('T', "how hot its chip is", temperature, "celsius"), row("T_{a}", "the circuit's temperature, that of the air around it", ambient, "celsius"), row('P', "the power that the whole part takes up", power, "watt"), row("R_{θ}", "its thermal resistance, from the chip to the air", resistance, "kelvin_per_watt")];
		if (state === "warming") return { state: "It is as warm as its power makes it.", text: "At rest as much heat leaves its chip as its power makes. The warmer it is than the air, the more leaves it, so there is one temperature for each power. The part's currents follow that temperature, and its power follows them: so the solver finds all of it at once.", laws: ["T = T_{a} + R_{θ} · P"], rows: rows };
		if (state !== "moving") {
			const told = {
				adrift: ["It has no temperature at which it stays.", "No temperature up to " + Units.format(Heat.hottest, "celsius") + ", where its model ends, is hot enough for as much heat to leave it as its power makes, which often grows the hotter it gets. So a run starts with every part at the circuit's temperature, and shows how this one goes up."],
				waits: ["It starts cold.", "Another part of the circuit has no temperature at which it stays, so there is no telling how warm this one gets beside it. A run starts with every part at the circuit's temperature, and shows it."],
				stays: ["It starts cold.", "The setting Heat has a run start with it at the circuit's temperature, as when the power comes on. In the run its power warms it up."]
			}[state];
			return { state: told[0], text: told[1], laws: ["T = T_{a}"], rows: rows };
		}
		// It is where this power takes it in the end, by what the solver lets pass, or on its way there.
		const rise = resistance * power;
		const there = Math.abs(temperature - ambient - rise) <= options.reltol * Math.abs(rise) + options.vntol;
		return {
			state: there || temperature === before ? "Its temperature stays." : temperature > before ? "It warms up." : "It cools down.",
			text: "Its power warms its chip, and from there the heat goes through the package into the air: a row of thermal resistances with heat capacities, each with a time of its own. The solver takes the power for a straight line over the step. Then all of the temperature at its end is known, but for what the power there adds.",
			laws: ["T = T_{a} + Σ θ_{k}", "τ_{k} · dθ_{k} / dt + θ_{k} = R_{k} · P", "T = T_{0} + Z · P"],
			rows: rows.concat(row("T_{0}", "what it comes to with no power at the end of the step", carried, "celsius"), row('Z', "what each watt there adds", share, "kelvin_per_watt"), row("T_{1}", "how hot it was at the time point before", before, "celsius"))
		};
	}

	static #logic_input({ state, voltage, supply, low, high, curve, capacitance }, reading) {
		const row = this.#row;
		const rows = [row('V', "voltage at it", voltage, "volt"), row("V_{IL}", "a 0 up to here", low, "volt"), row("V_{IH}", "a 1 from here on", high, "volt"), row("V_{CC}", "voltage of its supply", supply, "volt"), row('C', "its capacitance", capacitance, "farad")];
		if (curve !== null) rows.push(row("I_{in}", "what it takes at that voltage, by its curve", curve, "ampere"));
		return { state: "It reads " + state + '.', text: "Here the logic meets the voltages. It reads a 0 or a 1, or X where the voltage is in between, and to the circuit it is " + (curve === null ? "a capacitance." : "a capacitance and the current that its input takes."), laws: [], rows: rows.concat(row('I', "current into it", reading.current, "ampere")) };
	}

	static #logic_output({ state, voltage, supply, current, conductance, moves }, reading) {
		const row = this.#row;
		const rows = [row('V', "voltage at it", voltage, "volt"), row("V_{CC}", "voltage of its supply", supply, "volt")];
		if (state !== 'Z') rows.push(row("I_{out}", "what it gives at that voltage", current, "ampere"), row('G', "how that falls as its voltage rises", conductance, "siemens"));
		return {
			state: state === 'Z' ? "It lets go of its net." : "It drives a " + state + (moves ? ", and is on its way there." : '.'), text: "Here the logic meets the voltages. " + (state === 'Z' ? "It takes and gives no current." : "It is a voltage behind a resistance, by its datasheet's numbers or its own circuit's."), laws: [], rows: rows.concat(row('I', "current into it", reading.current, "ampere"))
		};
	}
}
