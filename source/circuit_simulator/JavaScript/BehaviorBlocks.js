/*
	circuit_simulator: blocks that run from what they do (level 4, roadmap step 6.7), without the DOM. A definition's behavior is a
	text (Behavior.js), and an instance of it with level "behavior" is one part of the gate-level engine that runs from it, in place of the parts
	inside (Logic.js). Tests/behavior.js tests it.

	Its pins are the ports of the block: inputs and outputs by their names, a bus's without its brackets, and one that works both
	ways as an input and an output at once, whose value the text lets go with Z. The text says nothing of the supply and the ground pin: outside of
	its family's range its outputs are unknown, and the supply's current, where the text gives one, goes from one pin to the other.
	A block without a supply pin is supplied by the net of the power symbol inside it, or, with none there or of several names, by
	the net named VCC, as the gate-level parts in it would be.

	Where a pin meets a voltage (roadmap step 6.5), its bridges have the numbers of the logic family that the text names (Families.js), and
	those that the text itself gives for the pin. A pin that works both ways has two, one that drives and one that reads.

	Delays: those of the text, typical or maximum as the instance's own value timing says; for a text without any, the longest
	that the check of this level measured on the drawn circuit (Levels.js).

	A net that only parts of the gate level are on has a value and no voltage, but for one on which chips would not agree on that: a 74HC input is not sure of the 1 of a 74LS output, and
	two chips on two supplies have each its own levels. Such a net gets a voltage as well (unlike), and warnings says so where it is for the families.

	Not modeled: how a delay follows the load, but for what the output's own resistance adds on a net with a voltage; how it follows the
	temperature; a supply current that depends on what the block does.
*/
class BehaviorBlocks {
	/////////////////////////// Static

	/////////// Variables

	// The net that supplies a block without a supply pin and without a power symbol inside it.
	static supply_name = "VCC";

	// The value of an instance that says which of its text's times count, where it gives two (LogicParts' parts have the same).
	static timing_field = { key: "timing", label: "Timing", unit: "none", initial: "typical", dc: false, choices: [{ value: "typical", label: "Typical", aliases: "typ" }, { value: "maximum", label: "Slowest", aliases: "max maximum worst" }], hint: "Typical: the datasheet's typical delays. Slowest: the longest it guarantees, for a circuit that must work with any chip." };

	static #roles = { input: "in", output: "out", both: "both", power: null, ground: null };

	// How many chips a warning names one by one (warnings).
	static #listed_limit = 5;


	/////////// APIs

	// Whether an instance runs from its block's behavior.
	static runs(part) {
		return part.level === "behavior" && Boolean(Parts.types[part.type].block && Parts.types[part.type].behaving);
	}

	// A block's pins as its text has them (Behavior.read), those of the supply and the ground left out: pins, Blocks.pins'.
	static pins(pins) {
		const named = [];
		for (const { name, direction } of pins) {
			if (this.#roles[direction] === null) continue;
			const bus = Buses.parse(name);
			named.push({ name: bus ? bus.stem : name, width: bus ? bus.width : 1, direction: direction });
		}
		return named;
	}

	// Why a block cannot run from its text, { text, line }, the line's number or 0; or null when it can.
	static problem(block, pins = Blocks.pins(block)) {
		if (!block.behavior) return { text: "It has no behavior yet.", line: 0 };
		const { program, problem, line } = Behavior.read(block.behavior, this.pins(pins));
		if (problem) return { text: problem, line: line || 0 };
		const family = program.family || Families.usual;
		if (!Families.has(family)) return { text: "No numbers are known for the family " + family + ". There are " + Families.names().join(", ") + '.', line: 0 };
		// Only the outputs of CMOS are known at more than one supply, and only they have bus drivers of their own.
		const only = Families.only_supply(family);
		for (const { supply, bus, line: number } of program.drives) {
			if (supply !== null && only !== null && supply !== only) return { text: "Line " + number + ": an output of " + family + " is known at " + Units.format(only, "volt") + " alone. Put this line above the first “at … V”.", line: number };
			if (bus && !Families.is_cmos(family)) return { text: "Line " + number + ": for a bus driver of " + family + " there are no numbers of its own. Say what it delivers: VOH 3.4 V at 3 mA, VOL 0.35 V at 24 mA, IOS 70 mA.", line: number };
		}
		return null;
	}

	/*
		What makes a block's type one that runs from its text: { roles, parts, program, family, supply, ground, inner, inputs, outputs, timed, one }, or null for one
		without a text that can be read. supply and ground: the places of those pins, -1 for none; inner: the net of the power symbol inside one without a
		supply pin (Blocks.inner_supply), or null. inputs and outputs: for each place of a pin the ones of its bits
		in the program. timed: whether its times are two, typical and maximum. one: whether it is one chip, in a body of its own, and not a circuit of several.
	*/
	static logic(block, pins) {
		if (this.problem(block, pins)) return null;
		const named = this.pins(pins);
		const { program } = Behavior.read(block.behavior, named);
		const logic = { program: program, family: program.family || Families.usual, supply: -1, ground: -1, inner: null, inputs: [], outputs: [], timed: false, one: Boolean(block.package) };
		const roles = [];
		// The place among all pins of each that the text knows.
		const at = [];
		for (const [index, { direction }] of pins.entries()) {
			const role = this.#roles[direction];
			roles.push(role);
			logic.inputs.push([]);
			logic.outputs.push([]);
			if (role) at.push(index);
			else logic[direction === "power" ? "supply" : "ground"] = index;
		}
		if (logic.supply < 0) logic.inner = Blocks.inner_supply(block);
		for (const [place, { pin }] of program.inputs.entries()) logic.inputs[at[pin]].push(place);
		for (const [place, { pin }] of program.outputs.entries()) logic.outputs[at[pin]].push(place);
		for (const { list } of program.delays)
			for (const times of list)
				for (const [typical, maximum] of Object.values(times)) logic.timed = logic.timed || typical !== maximum;
		logic.roles = () => roles;
		// nets: for each pin its bits' nets, the lowest first; heard: the ones it reads, where they differ (LogicParts.netlist).
		logic.parts = (part, nets, heard) => {
			const inputs = [];
			const outputs = [];
			for (const { pin, bit } of program.inputs) inputs.push(heard[at[pin]][bit]);
			for (const { pin, bit } of program.outputs) outputs.push(nets[at[pin]][bit]);
			const which = this.which(part);
			const timing = { range: Families.range(logic.family), which: which === "maximum" ? 1 : 0, slope: Families.transition(logic.family, which), delays: program.delays.length ? null : this.measured(block) };
			return [{ id: part.id, kind: "behavior", inputs: inputs, outputs: outputs, text: block.behavior, pins: named, timing: timing }];
		};
		return logic;
	}

	// The delays that the check of a text without any measured on the drawn circuit, as a program has them, or null before one.
	static measured(block) {
		const check = block.checks ? block.checks.behavior : null;
		return check && check.delays ? check.delays : null;
	}

	// Which of its times an instance goes by.
	static which(part) {
		return part.values.timing === "maximum" ? "maximum" : "typical";
	}

	// The value fields that an instance of a block has.
	static fields(logic) {
		return logic && logic.timed ? [this.timing_field] : [];
	}

	/*
		The element between a pin of an instance and its node (Bridges.element): bridge, as there, with the place of its pin and of its bit.
	*/
	static bridge(part, bridge) {
		const { family } = Parts.types[part.type].behaving;
		const nodes = [bridge.node, bridge.supply.node, 0];
		if (bridge.role === "in") return Object.assign({ id: bridge.id, kind: "logic_input", nodes: nodes }, Families.input(family, this.#points(part, bridge.pin, bridge.bit)));
		return { id: bridge.id, kind: "logic_output", nodes: nodes, net: bridge.net, output: Families.output(family, this.#drive(part, bridge.pin, bridge.bit), this.which(part)) };
	}

	// What an instance draws from its supply by itself, a resistor from the node of that pin to ground that takes the text's typical current at the voltage it is for; or null for a text without one. rests: whether that is all that is known of it, what it draws while nothing changes (Energy.js).
	static draw(part, node) {
		const { program, family, supply } = Parts.types[part.type].behaving;
		if (!program.current || supply < 0 || !(node > 0) || !(program.current.typical > 0)) return null;
		return { id: part.id + '.' + Parts.pin_names(part)[supply], kind: "resistor", nodes: [node, 0], resistance: (program.current.supply || Families.supply(family)) / program.current.typical, draw: true, rests: Families.is_cmos(family) };
	}

	// What an input is to a node of a network of switches (Bridges.weight), and what an output drives one through (Bridges.way).
	static weight(part) {
		return Families.weight(Parts.types[part.type].behaving.family);
	}

	static way(part, pin, supply) {
		const { family } = Parts.types[part.type].behaving;
		const resistance = Families.resistance(family, this.#drive(part, pin, 0), this.which(part), supply);
		return { resistance: resistance, weak: resistance };
	}

	// What an instance is to the nets it is on (LogicParts.netlist): capacitance, what an input weighs; card, whether it is one of the 74HC family; levels, those it reads a voltage by, or null for that family's.
	static load(part) {
		const { family } = Parts.types[part.type].behaving;
		const { capacitance, levels } = Families.input(family, null);
		return { capacitance: capacitance, card: family === Families.usual, levels: family === Families.usual ? null : levels };
	}

	/*
		The nets of logic alone that need a voltage all the same, as their chips do not agree on what a 0 and a 1 is (see the header): Map(root -> { part, index, readers }), part and index a pin on it, readers those who may not
		read what another family gives, [{ part, pin, family, from }], with that family. Only the chips whose texts name their family are asked: any other part is a gate without a chip around it. parts: those of the gate level; pins: Map(part id -> for
		each pin the roots of its bits); supply(part): the root of the net that supplies it; node(root): that net's node, 0 for ground and -1 for none.
	*/
	static unlike(parts, pins, supply, node) {
		const nets = new Map();
		for (const part of parts) {
			const { behaving } = Parts.types[part.type];
			if (!this.runs(part) || !behaving.program.family) continue;
			const root = supply(part);
			// One without a supply gives nothing.
			if (root === null || node(root) < 1) continue;
			for (const [index, role] of behaving.roles().entries())
				for (const at of role ? pins.get(part.id)[index] : []) {
					if (node(at) >= 0) continue;
					if (!nets.has(at)) nets.set(at, { part: part, index: index, outputs: [], inputs: [] });
					const pin = { part: part, index: index, family: behaving.family, supply: root };
					if (role !== "in") nets.get(at).outputs.push(pin);
					if (role !== "out") nets.get(at).inputs.push(pin);
				}
		}
		const unlike = new Map();
		for (const [at, { part, index, outputs, inputs }] of nets) {
			const readers = [];
			let apart = false;
			for (const input of inputs)
				for (const output of outputs) {
					if (output.supply !== input.supply) apart = true;
					if (!Families.reads(input.family, output.family)) readers.push({ part: input.part, pin: input.index, family: input.family, from: output.family });
				}
			if (apart || readers.length) unlike.set(at, { part: part, index: index, readers: readers });
		}
		return unlike;
	}

	// What to say about those nets (unlike), for the circuit's warnings: one for each two families, [{ message, nodes, elements }]. first(what, part, pin): whether what is to be said of a pin of a part (Circuit.once).
	static warnings(unlike, first) {
		const pairs = new Map();
		for (const { readers } of unlike.values())
			for (const { part, pin, family, from } of readers) {
				const key = family + ' ' + from;
				if (!first(key + ' ' + pin, part, pin)) continue;
				if (!pairs.has(key)) pairs.set(key, { family: family, from: from, parts: new Map() });
				const { parts } = pairs.get(key);
				if (!parts.has(part.id)) parts.set(part.id, new Map());
				parts.get(part.id).set(pin, Parts.pin_names(part)[pin]);
			}
		const found = [];
		for (const { family, from, parts } of pairs.values()) {
			const texts = [];
			let count = 0;
			for (const [id, pins] of parts) {
				count += pins.size;
				const names = [];
				for (const pin of Array.from(pins.keys()).sort((a, b) => a - b)) names.push(pins.get(pin));
				if (texts.length < this.#listed_limit) texts.push(id + "'s " + (names.length === 1 ? "input " : "inputs ") + Contention.listed(names));
			}
			if (parts.size > texts.length) texts.push("those of " + (parts.size - texts.length) + " more");
			const supply = Families.supply(from);
			const { levels } = Families.input(family, null);
			const one = count === 1;
			// Never of 74HC, whose 1 is all of its supply.
			const { guaranteed, output } = Families.cards[from];
			const gives = guaranteed ? (one ? "is" : "are") + " sure to give only " + Units.format(output.high[0][0], "volt", 2) : (one ? "gives" : "give") + " about " + Units.format(Families.unloaded(from).high, "volt", 2);
			found.push({
				message: Contention.listed(texts) + " (" + family + (one ? ") is on an output of " : ") are on outputs of ") + from + ", which " + gives + " for a 1. At " + Units.format(supply, "volt") + ' ' + family + " is sure of a 1 only from " + Units.format(Bridges.between(levels.points, levels.high, supply), "volt", 2) + " on; below that it reads X. Take 74HCT chips, which need " + Units.format(Families.cards["74HCT"].high, "volt") + ", or put a pull-up resistor on " + (one ? "the wire." : "each wire."),
				nodes: [],
				elements: Array.from(parts.keys())
			});
		}
		return found;
	}

	// The leads of an instance's outputs (Logic.js): bridged, for each of the program's outputs whether it is on a bridge.
	static leads(part, bridged) {
		const { family } = Parts.types[part.type].behaving;
		const leads = [];
		for (const [place, one] of bridged.entries()) leads.push(one ? Families.output(family, this.#given(part, place), this.which(part)).leads : null);
		return leads;
	}

	/*
		What to say about the instances that run from a text, for the circuit's warnings: [{ message, nodes, elements, lacks }], lacks "power" or "ground" where it is that this is missing, else null (Unwired.js). blocks: [{ part, supply, grounded }]:
		the instance, its supply (LogicParts.netlist) and whether its ground pin is on ground.
	*/
	static problems(blocks) {
		const found = [];
		const say = (part, message, lacks = null) => found.push({ message: message, nodes: [], elements: [part.id], lacks: lacks });
		for (const { part, supply, grounded } of blocks) {
			const { family, supply: pin } = Parts.types[part.type].behaving;
			if (part.overrides) say(part, part.id + " has values of its own inside, which its block's behavior does not know: it does what the behavior says.");
			if (supply.dead) say(part, part.id + " has no supply, so its outputs are unknown (X): put " + Units.format(Families.supply(family), "volt") + " on " + (pin < 0 ? "the net " + supply.name : "its supply pin") + '.', "power");
			if (!grounded) say(part, part.id + "'s ground pin is not on ground. A block that runs from its behavior counts its voltages from ground.", "ground");
		}
		return found;
	}

	// What is out of the family's conditions at a reading (Parts.checks): its supply, an input of CMOS beyond it, and an output that carries more than the current its level is given for.
	static checks(part, reading) {
		const { family, program, inputs, outputs } = Parts.types[part.type].behaving;
		const range = Families.range(family);
		const found = [];
		const wrong = reading.supply !== null && reading.supply > 0 ? LogicParts.wrong_supply(range, reading.supply, ", so what it does here is unknown (X).") : null;
		if (wrong !== null) found.push({ level: "rating", message: "Its supply is " + Units.format(reading.supply, "volt", 3) + ". " + family + " is specified from " + Units.format(range[0], "volt") + " to " + Units.format(range[1], "volt") + wrong });
		const names = Parts.pin_names(part);
		if (Families.is_cmos(family) && reading.supply !== null)
			for (const [pin, places] of inputs.entries())
				if (places.length === 1 && LogicParts.is_beyond(reading, pin)) found.push(LogicParts.beyond(reading, pin, names[pin]));
		for (const [pin, places] of outputs.entries()) {
			if (places.length !== 1) continue;
			const current = reading.terminals[pin];
			const rated = Families.rated(family, this.#drive(part, pin, 0));
			const low = current > 0;
			const most = low ? rated.low : rated.high;
			if (Math.abs(current) <= most * 1.001) continue;
			const { slot } = program.outputs[places[0]];
			// Only while it drives: at Z the current is its input's.
			if (!reading.values || !reading.values[pin].length || slot < 0 || reading.values[pin][0] === Logic.open) continue;
			found.push({ level: "note", message: "Its output " + names[pin] + (low ? " takes in " : " gives ") + Units.format(Math.abs(current), "ampere", 3) + ", and its " + (low ? '0' : '1') + " is specified up to " + Units.format(most, "ampere") + ": past that its voltage is " + (low ? "higher" : "lower") + " than other inputs may need." });
		}
		return found;
	}

	// Past these the chip is damaged (Parts.limits): the family's absolute maximum ratings. What may pass its supply pin and its ground pin holds for one chip, and not for a circuit of several in a block.
	static limits(part) {
		const { family, program, outputs, supply, ground, one } = Parts.types[part.type].behaving;
		const { supply_voltage, reverse_supply } = Families.ratings(family);
		const names = Parts.pin_names(part);
		const limits = [];
		for (const [pin, places] of outputs.entries()) {
			const { amperes } = places.length === 1 ? this.most(part, places[0]) : {};
			if (amperes) limits.push({ what: "output " + names[pin] + "'s current", unit: "ampere", read: { element: '.' + names[pin], quantity: "current" }, way: 0, max: amperes, window: Parts.averaging, note: family + ", either way" });
		}
		let bus = false;
		for (const drive of program.drives) bus = bus || Boolean(drive.bus);
		const through = one ? Families.most_through(family, bus) : null;
		if (through)
			for (const pin of [supply, ground])
				if (pin >= 0) limits.push({ what: "current through " + names[pin], unit: "ampere", read: { through: pin }, way: 0, max: through, window: Parts.averaging, note: family + (bus ? " with bus drivers" : '') + ", all outputs together" });
		limits.push({ what: "supply voltage", unit: "volt", read: { supply: true }, way: 1, max: supply_voltage, window: 0, note: family });
		limits.push({ what: "supply voltage", unit: "volt", read: { supply: true }, way: -1, max: reverse_supply, window: 0, note: family, say: (value) => "Its supply was " + Units.format(-value, "volt", 3) + ", the wrong way round: past " + Units.format(-reverse_supply, "volt", 3) + ", " + family + "'s absolute maximum, it is damaged." });
		return limits;
	}

	// The most current that an output of an instance may carry, by its family's absolute maximum ratings: { family, amperes }, amperes null where these have none. place: the output's in the program.
	static most(part, place) {
		const { family } = Parts.types[part.type].behaving;
		return { family: family, amperes: Families.most(family, this.#given(part, place)) };
	}

	// Where the numbers of a block's pins are from that its text does not give (behaving, as its type has it): its family's, and those of bus drivers where it has some.
	static source({ program, family }) {
		for (const { bus } of program.drives)
			if (bus) return Families.source(family) + "; its bus drivers: " + Models.logic.bus_driver.source;
		return Families.source(family);
	}

	// What a rule of the text's times that was broken says (Logic.warnings): pin and clock, the inputs' places in the program; value and limit in seconds.
	static warning_text(part, { rule, pin, value, limit, time, clock }) {
		const { program } = Parts.types[part.type].behaving;
		const { name } = program.inputs[pin];
		let edge = "the edge";
		for (const { rule: kind, pins, at } of program.limits)
			if (kind === rule && at && pins.includes(pin)) edge = program.inputs[at.input].name + "'s " + (at.rising ? "rising" : "falling") + " edge";
		const lasted = Units.format(value, "second", 3);
		const least = Units.format(limit, "second", 3);
		const when = " at t = " + Units.format(time, "second", 6);
		const after = " What depends on it is unknown (X) from there.";
		if (rule === "setup") return part.id + ": " + name + " changed " + lasted + " before " + edge + when + ". It must be steady for " + least + " before it (setup time)." + after;
		if (rule === "hold") return part.id + ": " + name + " changed " + lasted + " after " + edge + ", at t = " + Units.format(time, "second", 6) + ". It must stay for " + least + " after it (hold time)." + after;
		if (rule === "removal") return part.id + ": " + name + " was let go " + lasted + " before " + edge + when + ". It must be let go " + least + " before it (removal time)." + after;
		if (rule === "between") return part.id + ": " + name + " changed while " + program.inputs[clock].name + " was unknown (X), on its way to the edge" + when + ". Nobody knows whether the edge took it as it was before or after." + after;
		return part.id + ": a pulse of " + lasted + " on its " + name + " ended" + when + ". The shortest it takes is " + least + '.' + after;
	}


	/////////// Helpers

	// The current into one bit of a pin at some voltages, as the text gives it, or null for the family's.
	static #points(part, pin, bit) {
		const { program, inputs } = Parts.types[part.type].behaving;
		for (const { pins, points } of program.loads)
			if (pins.includes(inputs[pin][bit])) return points;
		return null;
	}

	// What the text says of an output's voltages and currents, or null for the family's: of one bit of a pin, or of the program's output at a place.
	static #drive(part, pin, bit) {
		return this.#given(part, Parts.types[part.type].behaving.outputs[pin][bit]);
	}

	static #given(part, place) {
		for (const drive of Parts.types[part.type].behaving.program.drives)
			if (drive.pins.includes(place)) return drive;
		return null;
	}
}
