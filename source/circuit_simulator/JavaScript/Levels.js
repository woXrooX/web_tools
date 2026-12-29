/*
	circuit_simulator: the level that an instance of a block is simulated at (roadmap step 6.7), without the DOM: the proof that a level
	does what the circuit in the block does, and the block's test vectors (roadmap step 6.8; Vectors.js). Tests/levels.js and Tests/vectors.js test it.

	The levels (list), by an instance's level (Circuit.js, the format):
	- none, or "drawn": as drawn, every part inside as what it is, transistors by the analog engine and gate-level parts by theirs.
	- "switch": its MOS transistors as switches (SwitchBlocks.js); a block of gates alone, each gate as its cell of transistors (roadmap step 7.6, GateCells.js). A gate
	  can have this level by itself too.
	- "gate": one part that runs from the timing tables measured on it (GateBlocks.js); a block of gates alone, each chip in it as its gates, where it would run from its
	  behavior (SwitchBlocks.as_gates, roadmap step 7.6).
	- "behavior": one part that runs from a description of what it does (Behavior.js).
	of says which of them a block has, and why it cannot run at one. A new instance starts at its block's own level, where the block
	says one: a chip of the library at its behavior.

	Check levels. A level above the drawn circuit is worth something only while it does the same, so a check runs the block
	at both, as LevelTest.js does, on the same changes of its inputs, and nobody can pick a level before its check
	has passed. The test around the block:
	- Where the circuit has voltages, each input has a voltage source with the edge of the 74HC datasheets' test circuit, 6 ns,
	  and each output that circuit's 50 pF, with a resistor to a source that pulls it both ways in turn: an output that
	  nothing holds follows it, so a level that takes a driven output for an open one, or the other way round, is found.
	- A pin that works both ways has a source behind a resistor, strong at every other of them and weak at the rest, then the other
	  way round, so that signals pass in both directions.
	- A circuit of gate-level parts alone has no voltages: its inputs are the logic's own, and an open output is Z. As switches it has none either: each output then
	  has those 50 pF on its node, which the delays of its gates are for too, and one that keeps its charge alone is open. A pin that works both ways is moved through the
	  strong resistor, whose time with what the pin weighs is not the block's: so nothing is timed from such a pin.
	What the inputs do: with few of them every change of one input in every state of the others, with more every
	combination; then what the block's test vectors do, which is how a circuit that remembers is led through its states; then single changes at random, from a
	generator with a stated seed. One input at a time, since two at the same moment are a race, which the circuit's times decide.

	A block with nothing inside but its ports has no drawn circuit: its behavior is all there is, so there is nothing to compare it with, and its
	test vectors are what it is held to.

	A block's checks (Circuit.js, the format): { switch: check, gate: check, behavior: check }, each { print, supply, temperature, inputs, every, vectors, random,
	seed, steps, compared, unknown, open, passed, delay, delays, mismatch }.
	print: what was compared (print below), so that a check is only worth something for the circuit it was made with.
	supply, temperature: what it was made at, in volts and °C; null for a circuit without voltages.
	every: "change", "combination" or null, what the first part of the steps went through; vectors and random: how many changes the
	second and the third had. compared, unknown and open: LevelTest's. delay: { input, output, to, below, above }, names of pins and
	times in seconds, the two times that differ the most, or null when no output moved. delays: for a behavior whose text gives no times, the
	longest that were measured on the drawn circuit, in the form of its program's (Behavior.js), which it then runs with; else null. mismatch: { inputs: { pin: '0' or '1' },
	output, expected, found }, the first value that differed, or null.

	The test of the vectors (test) puts the block on such a bench too, at any of its levels. What differs: a pin that works both ways has a strong
	source, which the table's Z lets go, and where there are voltages every output hangs on half the supply behind 100 kΩ, so one that nothing drives
	stands out as Z. On transistors that run as switches, a pin that works both ways has no voltage: there the test runs twice, with 100 kΩ to ground and
	to the supply, and what follows them is Z.
*/
class Levels {
	/////////////////////////// Static

	/////////// Variables

	// The levels above the drawn circuit, from below, by their keys: what the page calls them, on a button, beside an instance's symbol and in a sentence.
	static list = [
		{ key: "switch", label: "Switches", caption: "switches", as: "as switches" },
		{ key: "gate", label: "Gate level", caption: "gate level", as: "at the gate level" },
		{ key: "behavior", label: "Behavior", caption: "behavior", as: "from its behavior" }
	];
	// What an instance's level says that runs as drawn, where its block's instances start at another.
	static drawn = "drawn";

	// The most inputs with which every combination of them is tried.
	static most_inputs = 10;

	// Why a level cannot be checked, or not any further; line: the line of a text that cannot be read, or 0.
	static Stopped = class extends Error {
		constructor(message, line = 0) {
			super(message);
			this.line = line;
		}
	};

	// What the circuit in a block is called where there is nothing in it, or both transistors and gates.
	static #as_drawn = "As drawn";

	// The most inputs with which every change of one is tried in every state of the others, with voltages and without.
	static #every_change = { volts: 4, logic: 8 };
	// The random changes after that, and how many steps one run of the test has, with voltages and without.
	static #random_steps = { volts: 80, logic: 2000 };
	static #run_steps = { volts: 40, logic: 5000 };
	// The most changes that a check takes from the test vectors.
	static #most_directed = { volts: 400, logic: 20000 };
	static #seed = 1;

	// The test circuit: the load and the pull resistor of an output, and the resistances behind a pin that works both ways, a strong one and a weak one.
	static #load = 50e-12;
	static #pull = 1e5;
	static #ways = [100, 2200];
	// What counts as 0 and as 1, as parts of the supply, for a block without thresholds of its own: those of the 74HC family at 4.5 V (Models.logic), 1.35 V and 3.15 V; and between which an output that a resistor pulls to the middle counts as let go.
	static #thresholds = [0.3, 0.7];
	static #middle = [0.45, 0.55];

	// Delays that differ by less, in seconds, are called the same: the logic counts in picoseconds (Logic.js).
	static #same = 1e-11;
	// What an output's change is called among the delays of a program (Behavior.js), in the order in which they are written.
	static #changes = ["rise", "fall", "off_high", "off_low"];

	// Goes up when the engines change what a level does, so that checks made before no longer count.
	static #version = 1;

	// The texts of timing tables that print has worked out, by the tables; and the tool's own checks by their prints.
	static #hashes = new WeakMap();
	static #known = null;
	static #tests = 0;
	// Whether the instances of a type that are set to the gate level run as their gates, by the type, which is a new one after each edit (Blocks.bind).
	static #gated = new WeakMap();


	/////////// APIs

	// What the page calls the circuit as it is drawn: by what is in it, and by what that runs as.
	static drawn_label(project, block) {
		const { analog, logic } = this.#parts_in(project, block);
		return analog === logic || SwitchBlocks.hides_gates(project, block) ? this.#as_drawn : analog ? "Transistors" : "Gates";
	}

	static label(key) {
		for (const level of this.list)
			if (level.key === key) return level.label;
		return null;
	}

	// The level that an instance is set to run at, or null for one that runs as drawn, or a gate that runs as itself.
	static running(part) {
		if (SwitchBlocks.runs(part) || GateCells.runs(part)) return "switch";
		if (BehaviorBlocks.runs(part)) return "behavior";
		return GateBlocks.runs(part) || this.#as_gates(part) ? "gate" : null;
	}

	// The number (Parts.levels) of the level that an instance runs at: 1 for one that runs as drawn, or 3 where all that is drawn is gates. One of the tool's own blocks need not be in the project yet.
	static number(project, part) {
		const running = this.running(part);
		if (running) return { switch: 2, gate: 3, behavior: 4 }[running];
		const own = Blocks.of(project, part);
		const { analog, logic } = own ? this.#parts_in(project, own) : this.#parts_in({ blocks: Blocks.library_blocks(part.type) }, Blocks.library(part.type));
		return logic && !analog ? 3 : 1;
	}

	// Sets an instance to a level, one of list's keys, or drawn; or a gate, which has no block, to "switch" or drawn. As drawn is what an instance without a level is, but in a file one of a block that has its own says so (Circuit.js).
	static set(part, block, key) {
		if (key === this.drawn && !(block && block.level)) delete part.level;
		else part.level = key;
	}

	/*
		The instance along a path (Blocks.js) that runs as one part, so that nothing inside it is simulated: { id, as }, its path and its level in words, or null where
		there is none. The last on the path may be a gate, which is one unless it runs as its cell.
	*/
	static whole(project, path) {
		const known = new Map();
		let inside = null;
		for (const { path: id, part } of Blocks.trail(project, path) || []) {
			const runs = this.within(project, part, inside, known);
			if (runs.as) return { id: id, as: runs.as };
			({ inside } = runs);
		}
		return null;
	}

	/*
		The instance along a path that runs as switches, and so does all that is drawn in it: { id, cells }, its path and whether it is one of gates alone, which run as their cells of
		transistors; or null where there is none, or a part in between runs as one.
	*/
	static switched(project, path) {
		const known = new Map();
		let inside = null;
		let found = null;
		for (const { path: id, part } of Blocks.trail(project, path) || []) {
			const runs = this.within(project, part, inside, known);
			if (runs.as) return null;
			({ inside } = runs);
			if (inside.switched && !found) found = { id: id, cells: inside.cells };
		}
		return found;
	}

	/*
		What comes of an instance on a path, inside of what: { inside, as }. inside: how what is drawn in it runs, { switched, cells, opened }: whether as switches; whether gates do too, as
		their cells; and whether chips are laid as their gates though they would run from their behavior. as: its level in words where it runs as one part, else null. around: inside of the instance around it, or null; known: as SwitchBlocks has it.
	*/
	static within(project, part, around = null, known = new Map()) {
		const { switched, cells, opened } = around || { switched: false, cells: false, opened: false };
		if (GateCells.has(part)) return cells || GateCells.runs(part) ? { inside: { switched: true, cells: true, opened: opened }, as: null } : { inside: null, as: this.#as("gate") };
		if ((cells || opened) && SwitchBlocks.opens(project, part, known)) return { inside: around, as: null };
		if (Parts.is_logic(part)) return { inside: null, as: this.#as(part.level) };
		const block = Blocks.of(project, part);
		const inside = { switched: switched, cells: cells, opened: opened || SwitchBlocks.as_gates(project, part, known) };
		if (!switched && SwitchBlocks.runs(part) && !SwitchBlocks.problem(project, block, known)) Object.assign(inside, { switched: true, cells: SwitchBlocks.of_gates(project, block, known) });
		return { inside: inside, as: null };
	}

	/*
		What a gate, a chip or an instance on a path runs as because of an instance around it, though it is set to something else: a sentence, or null. One around it that runs as one part leaves nothing in
		it to run, which the page says of the whole sheet (whole).
	*/
	static around(project, path) {
		const trail = Blocks.trail(project, path) || [];
		const known = new Map();
		let inside = null;
		let by = null;
		for (const [index, { path: id, part }] of trail.entries()) {
			const last = index === trail.length - 1;
			const runs = this.within(project, part, inside, known);
			if (last && inside && by) {
				if (inside.switched && runs.inside && this.running(part) !== "switch") return by + " runs as switches, so in there it does too" + (GateCells.has(part) ? ": as its cell of transistors." : '.');
				if (inside.opened && !runs.as && SwitchBlocks.opens(project, part, known)) return by + " runs at the gate level, so in there it runs as its gates.";
			}
			if (runs.as) return null;
			if (!by || (inside && !inside.switched && runs.inside.switched)) by = runs.inside.switched || runs.inside.opened ? id : null;
			({ inside } = runs);
		}
		return null;
	}

	// What stands beside an instance's or a gate's symbol: the level it is set to, where that is not the one that its block's instances, or gates, start at; else nothing.
	static caption(part) {
		const running = this.running(part);
		const { definition } = Parts.types[part.type];
		const start = definition && definition.level ? definition.level : null;
		if (running === start) return '';
		for (const { key, caption } of this.list)
			if (key === running) return caption;
		return "as drawn";
	}

	/*
		The levels a block has beside its drawn circuit: [{ key, label, problem }], problem a sentence why it cannot run at that one, or
		null. One that is out of the question for what the block holds is left out.
	*/
	static of(project, block) {
		const { switches, analog, logic, cells } = this.#parts_in(project, block);
		const levels = [];
		for (const { key, label } of this.list) {
			let problem = null;
			if (key === "switch") {
				problem = SwitchBlocks.problem(project, block);
				// Gates beside what is no switch, a timer or a bipolar transistor: each can still be set to it by itself.
				if (!switches && (!cells || problem)) continue;
			}
			// Of gates alone, it needs no tables.
			if (key === "gate" && !SwitchBlocks.hides_gates(project, block)) {
				if (!analog || Gates.problem(project.blocks, block)) continue;
				if (logic) problem = "It holds parts of the gate level, which have times of their own: timing tables are made of transistors.";
				else if (ChipParts.supply(project, block) !== null) problem = ChipParts.untimed;
				else if (!block.timing) {
					problem = "It runs from timing tables, and this block has none yet: press Measure it, then Make timing tables.";
					for (const { direction } of Blocks.pins(block))
						if (direction === "both") problem = "It has a pin that works both ways, and timing tables hold one way only.";
				}
				else {
					const { supplies, powers } = Gates.roles(project.blocks, block);
					if (!supplies.length && powers.length !== 1) problem = "To run from timing tables it needs one supply from outside, at a supply pin or at the net of a power symbol inside it.";
				}
			}
			if (key === "behavior") {
				if (!block.behavior) continue;
				const wrong = BehaviorBlocks.problem(block);
				problem = wrong ? wrong.text : null;
			}
			levels.push({ key: key, label: label, problem: problem });
		}
		return levels;
	}

	/*
		What an instance of a block, or a gate, can be set to, the drawn circuit first: [{ key, label, on, ready, told }]: on, whether it is; ready, whether it can be picked: once its check has passed; told,
		how that stands (told), or "problem" with why it cannot run at that one, and null for the drawn circuit and for a gate, whose cell the tool's own tests compare with it.
	*/
	static choices(project, part, known = new Map()) {
		const running = this.running(part);
		if (GateCells.has(part)) return [{ key: this.drawn, label: "Gate level", on: running === null, ready: true, told: null }, { key: "switch", label: this.label("switch"), on: running === "switch", ready: true, told: null }];
		const block = Blocks.of(project, part);
		const choices = [];
		if (this.is_drawn(project, block)) choices.push({ key: this.drawn, label: this.drawn_label(project, block), on: running === null, ready: true, told: null });
		for (const { key, label, problem } of this.of(project, block)) {
			const told = problem ? { state: "problem", text: problem, info: null } : this.told(project, block, key, known);
			choices.push({ key: key, label: label, on: running === key, ready: told.state === "passed" || told.state === "only", told: told });
		}
		return choices;
	}

	/*
		What to set for all that is on a sheet to run at one level: { changes, left }. changes: Map(a gate or an instance -> its level's key, as set takes it), those that are at another one now;
		left: the ids of the instances on the sheet that cannot run so, or whose check has not passed. wanted: "made", each block as its instances start and each gate as itself, or one of list's keys.
		An instance that cannot run so as a whole, and runs as drawn, keeps to its circuit, and what is in it is set instead, once for all that are the same (Blocks.own_all). One of gates alone is at the gate level
		as it is drawn, unless some of them are in chips that run from their behavior.
	*/
	static all(project, sheet, wanted) {
		const changes = new Map();
		const left = [];
		const known = new Map();
		const seen = new Set();
		const set = (part, key) => {
			if ((this.running(part) || this.drawn) !== key) changes.set(part, key);
		};
		const look = (parts, outer) => {
			for (const part of parts) {
				if (GateCells.has(part)) {
					if (wanted !== "behavior") set(part, wanted === "switch" ? wanted : this.drawn);
					continue;
				}
				const block = Blocks.of(project, part);
				if (!block) continue;
				let found = wanted === "made" ? block.level || this.drawn : null;
				if (!found) {
					const { analog } = this.#parts_in(project, block);
					for (const { key, ready } of this.choices(project, part, known)) {
						const gates = wanted === "gate" && key === this.drawn && !analog && !SwitchBlocks.hides_gates(project, block);
						if (ready && (key === wanted || gates)) found = key;
					}
				}
				if (found) set(part, found);
				else if (outer) left.push(part.id);
				const inside = wanted === "made" || (wanted === "gate" && found === this.drawn) || (!found && this.running(part) === null);
				if (!inside || seen.has(block.id)) continue;
				seen.add(block.id);
				look(block.parts, false);
			}
		};
		look(sheet.parts, true);
		return { changes: changes, left: left };
	}

	/*
		How the levels in a circuit differ from those that everything starts at, in a few words: "As made", "Everything as switches", "Everything but PC as switches", "PC and B from their behavior, ALU as
		switches". What is inside an instance that runs as one part does not count, as it does not run.
	*/
	static words(project) {
		const groups = new Map();
		const seen = new Set();
		const look = (parts, prefix) => {
			for (const part of parts) {
				const block = Blocks.of(project, part);
				if (!block && !GateCells.has(part)) continue;
				const running = this.running(part);
				if (running !== (block && block.level ? block.level : null)) {
					if (!groups.has(running)) groups.set(running, []);
					groups.get(running).push(prefix + part.id);
				}
				if (!block || running !== null || seen.has(block.id)) continue;
				seen.add(block.id);
				look(block.parts, prefix + part.id + '.');
			}
		};
		look(project.parts, '');
		if (!groups.size) return "As made";
		const phrases = [];
		for (const [key, ids] of groups) {
			const as = key === null ? "as drawn" : this.#as(key);
			if (groups.size === 1 && key !== null && ids.length > 1) {
				const others = [];
				for (const part of this.all(project, project, key).changes.keys()) others.push(project.parts.includes(part) ? part.id : null);
				if (!others.length) return "Everything " + as;
				if (ids.length > 3 && others.length <= 3 && !others.includes(null)) return "Everything but " + this.#listed_words(others) + ' ' + as;
			}
			phrases.push((ids.length > 3 ? ids.length + " parts" : this.#listed_words(ids)) + ' ' + (ids.length > 1 ? as.replace("its", "their") : as));
		}
		return phrases.join(", ");
	}

	// What SwitchBlocks.count found, in words: "1,064 transistors in 184 gates; the 74F189 stays at its behavior".
	static count_text({ transistors, gates, left }) {
		const number = (count, word) => count.toLocaleString("en-US") + ' ' + word + (count === 1 ? '' : 's');
		return number(transistors, "transistor") + (gates ? " in " + number(gates, "gate") : '') + (left.length ? "; the " + this.#listed_words(left) + (left.length > 1 ? " stay at their behavior" : " stays at its behavior") : '');
	}

	// Whether there is anything in a block to run as drawn.
	static is_drawn(project, block) {
		const { analog, logic } = this.#parts_in(project, block);
		return analog || logic;
	}

	// The supply's voltage that a block is checked at.
	static supply(project, block) {
		if (block.timing) return block.timing.supply;
		return Gates.setup(project.blocks, block).supply;
	}

	// What a check compared, as a short text that changes with it: the circuit in the block, those inside it, and what the level runs from. known: as GateBlocks.print takes it.
	static print(project, block, key, known = new Map()) {
		let from = null;
		if (key === "gate" && block.timing) from = this.#hashed(block.timing);
		if (key === "behavior") {
			// The text means its pins by their names.
			const ports = [];
			for (const { port, name } of Blocks.pins(block)) ports.push([port, name]);
			from = [block.behavior || '', ports];
			// So does what is in its memories, where those inside it have it.
			if (block.memories) from.push(block.memories);
		}
		// A block with gates in it may run as their cells, whose circuit is not in the block's.
		if (key === "switch" && SwitchBlocks.of_gates(project, block)) from = GateCells.version;
		return GateBlocks.hash(JSON.stringify([this.#version, GateBlocks.print(project, block, known), key, from]));
	}

	/*
		How a level's check stands: { state, check }: "passed", "failed", "old" for one made before the block was changed, "none", or "only" for a
		block that has nothing to check it against. A block that the tool's own library has too takes that one's check, where it has none.
	*/
	static state(project, block, key, known = new Map()) {
		if (key === "behavior" && !this.is_drawn(project, block)) return { state: "only", check: null };
		const print = this.print(project, block, key, known);
		const own = block.checks ? block.checks[key] : null;
		for (const check of [own, this.#shipped(print)])
			if (check && check.print === print) return { state: check.passed ? "passed" : "failed", check: check };
		return { state: own ? "old" : "none", check: own || null };
	}

	/*
		The same in words, for the panel: { state, text, info }: text a few of them, and info how the check was made, or null where there is none.
	*/
	static told(project, block, key, known = new Map()) {
		const { state, check } = this.state(project, block, key, known);
		if (state === "none") return { state: state, text: "not checked yet.", info: null };
		if (state === "old") return { state: state, text: "changed since its check.", info: null };
		if (state === "only") return { state: state, text: "nothing is drawn to check it against, so its test vectors say whether it is right.", info: null };
		const { delay, delays, mismatch, supply, temperature } = check;
		const off = delay ? Math.abs(delay.above - delay.below) : 0;
		let text = "checked" + (off >= this.#same ? ", its delays within " + Units.format(off, "second", 2) : delay ? ", with the same delays" : delays ? ", with the delays measured there" : '') + '.';
		if (mismatch) text = "not the same: " + mismatch.output + " is " + mismatch.found + " and should be " + mismatch.expected + '.';
		const at = supply === null ? '' : " Checked at " + Units.format(supply, "volt") + (temperature === null ? '' : " and " + Units.format(temperature, "celsius")) + '.';
		return { state: state, text: text, info: this.text(check, { below: this.drawn_label(project, block) }) + at };
	}

	// Whether an instance may be set to a level: it can run there, and the check has passed.
	static may(project, block, key) {
		if (key === null) return true;
		for (const level of this.of(project, block))
			if (level.key === key) return !level.problem && ["passed", "only"].includes(this.state(project, block, key).state);
		return false;
	}

	/*
		What to say about the instances whose level is not known to be right, for the circuit's warnings: [{ message, nodes, elements }], once for each
		block and level. A file can set a level that was never checked, and a block can change after its check: the instance runs at its level all the same.
		And about those that run as drawn, where a behavior is all there is. parts: all of the circuit, with those inside blocks (Blocks.flatten).
	*/
	static problems(project, parts) {
		const found = new Map();
		const prints = new Map();
		for (const part of parts) {
			if (!Blocks.is(part)) continue;
			const { level = this.drawn } = part;
			const key = part.type + ' ' + level;
			const block = Blocks.of(project, part);
			if (!found.has(key)) found.set(key, { message: level === this.drawn ? this.#undrawn(project, block) : this.#doubt(project, block, level, prints), nodes: [], elements: [] });
			found.get(key).elements.push(part.id);
		}
		const list = [];
		for (const entry of found.values())
			if (entry.message) list.push(entry);
		return list;
	}

	/*
		Checks a level of a type of block, one step after the other: a generator that yields { job, plan, about, done, total }, job "levels" (Runner.run), takes
		LevelTest.run's answer to each plan, and returns { check } (see the header) or { problem }, why there is none.
	*/
	static *check(project, type, key) {
		try {
			const work = Blocks.aside(() => this.#setup(project, type, key));
			const names = { inputs: [], outputs: [] };
			const check = { print: work.print, supply: work.volts ? work.supply : null, temperature: work.volts ? project.settings.temperature : null, inputs: work.inputs.length, every: work.every, vectors: work.directed, random: work.random, seed: this.#seed, steps: 0, compared: 0, unknown: 0, open: 0, passed: false, delay: null, delays: null, mismatch: null };
			for (const { name } of work.inputs) names.inputs.push(name);
			for (const { name } of work.outputs) names.outputs.push(name);
			const measured = new Map();
			for (const [index, { role, steps }] of work.runs.entries()) {
				const plan = Blocks.aside(() => this.#plan(project, type, key, work, role, steps));
				const answer = yield { job: "levels", plan: plan, about: work.label + " against " + work.below.toLowerCase(), done: index, total: work.runs.length };
				if (answer.problem) return { problem: (answer.below ? work.below : work.label) + ": " + answer.problem };
				check.steps += answer.steps;
				for (const count of ["compared", "unknown", "open"]) check[count] += answer[count];
				for (const { input, output, to, longest, below, above } of answer.delays) {
					// As switches, a pin that works both ways is moved through the test's resistor (see the header).
					const fair = work.timed && !(key === "switch" && !work.volts && work.inputs[input].both >= 0);
					if (fair && (!check.delay || Math.abs(above - below) > Math.abs(check.delay.above - check.delay.below))) check.delay = { input: names.inputs[input], output: names.outputs[output], to: to, below: this.#rounded(below), above: this.#rounded(above) };
					if (!work.timed) this.#longest(measured, input, output, to, longest);
				}
				if (!answer.mismatch) continue;
				const { step, output, expected, found } = answer.mismatch;
				const inputs = {};
				for (const [place, name] of names.inputs.entries()) inputs[name] = String(steps[step][place]);
				check.mismatch = { inputs: inputs, output: names.outputs[output], expected: expected, found: found };
				return { check: check };
			}
			if (!check.compared) return { problem: "None of its outputs ever had a value, so there was nothing to compare." };
			check.passed = true;
			if (!work.timed) check.delays = this.#listed(measured);
			return { check: check };
		}
		catch (error) {
			if (!(error instanceof Levels.Stopped)) throw error;
			return { problem: error.message };
		}
	}

	/*
		Runs a type of block's test vectors at a level, null for as drawn: a generator as check is, whose job is "vectors" (LevelTest.play). It returns { result } or {
		problem, line }: result: { table, rows, failed, first, supply, temperature }: table, Vectors.read's; rows: for each of its rows { time, cells }, the circuit's time when it was
		compared and Vectors.compare's; failed: how many rows differ; first: the first difference, { row, column, line, name, expected, found, time },
		or null.
	*/
	static *test(project, type, key) {
		try {
			const { table, work } = Blocks.aside(() => this.#tested(project, type, key));
			const steps = Vectors.steps(table);
			const rows = [];
			for (const { bits } of steps) rows.push(bits);
			const result = { table: table, rows: [], failed: 0, first: null, supply: work.volts ? work.supply : null, temperature: work.volts ? project.settings.temperature : null };
			// What each output has after each step: of the run before too, where there are two.
			const before = [];
			for (let run = 1; run <= work.times; run++) {
				const plan = Object.assign(Blocks.aside(() => this.#plan(project, type, key, work, run - 1, rows)), { id: ++this.#tests });
				// One bench, at the level itself.
				[, plan.bench] = plan.benches;
				delete plan.benches;
				let step = 0;
				for (let next = plan, done = false; !done; next = { id: plan.id }) {
					const answer = yield { job: "vectors", plan: next, about: "Its test vectors", done: (run - 1) * steps.length + step, total: work.times * steps.length };
					if (answer.problem) return { problem: answer.problem, line: 0 };
					({ done } = answer);
					for (const { values, time } of answer.rows) {
						if (run < work.times) before.push(values);
						else this.#compared(result, steps[step].row, this.#either(work, before[step], values), time);
						step++;
					}
				}
			}
			return { result: result };
		}
		catch (error) {
			if (!(error instanceof Levels.Stopped)) throw error;
			return { problem: error.message, line: error.line };
		}
	}

	// Which rows of a test the page shows, at most so many: { from, to }, from shortly before the first that differs, to the one after the last.
	static shown(result, most) {
		const count = result.rows.length;
		const from = Math.max(0, Math.min(result.first ? result.first.row - 3 : 0, count - most));
		return { from: from, to: Math.min(count, from + most) };
	}

	// How a test came out, a sentence or two, for the page.
	static summary({ rows, failed, first, supply, temperature }) {
		const count = rows.length === 1 ? "1 row" : rows.length + " rows";
		const at = supply === null ? '' : ", at " + Units.format(supply, "volt") + " and " + Units.format(temperature, "celsius");
		if (!first) return (rows.length === 1 ? "Its row passes" : "All " + count + " pass") + at + '.';
		return "Line " + first.line + " fails, " + Units.format(first.time, "second", 3) + " after the start: " + first.name + " is " + first.found + " and should be " + first.expected + ". " + failed + " of " + count + (failed === 1 ? " fails" : " fail") + at + '.';
	}

	// The types of the library's blocks that have test vectors: all but the clock module, as nothing outside sets an oscillator (Modules.js).
	static with_vectors() {
		const types = [];
		for (const type of Blocks.library_types())
			if (Blocks.library(type).vectors) types.push(type);
		return types;
	}

	/*
		The test vectors of a block of the tool's own library, by its type, at every level it has, for the validation panel: a generator as test is, whose done and total go over all of its levels. It returns one result, as
		Validation.run gives its own: { id, group, title, about, passed, checks, error }.
	*/
	static *validate(type) {
		const project = Circuit.empty();
		project.blocks = Blocks.library_blocks(type);
		const block = Blocks.library(type);
		// The page's own definitions stay bound between two steps.
		const levels = Blocks.aside(() => {
			Blocks.bind(project.blocks);
			const list = this.is_drawn(project, block) ? [{ key: null, label: this.drawn_label(project, block) }] : [];
			for (const level of this.of(project, block))
				if (!level.problem) list.push(level);
			return list;
		});
		const checks = [];
		for (const [index, { key, label }] of levels.entries()) {
			const work = this.test(project, type, key);
			let turn = work.next();
			while (!turn.done) turn = work.next(yield Object.assign(turn.value, { done: index + turn.value.done / turn.value.total, total: levels.length }));
			const { result, problem } = turn.value;
			if (problem) checks.push({ label: label, value: problem, limit: "a result", unit: "none", passed: false });
			else checks.push({ label: label + ", " + result.rows.length + " rows" + (result.first ? ": " + this.summary(result) : ''), value: result.failed, limit: 0, unit: "none", passed: result.failed === 0 && result.rows.length > 0 });
		}
		let passed = checks.length > 0;
		for (const check of checks)
			if (!check.passed) passed = false;
		return { id: type, group: "Test vectors", title: block.name, about: "Its own table of inputs and expected outputs, at every level it has. A check gives how many rows fail.", passed: passed, checks: checks, error: null };
	}

	// Runs a check or a test to its end right here, for the tests and in Node.
	static finish(work) {
		let turn = work.next();
		while (!turn.done) turn = work.next(turn.value.job === "vectors" ? LevelTest.play(turn.value.plan) : LevelTest.run(turn.value.plan));
		return turn.value;
	}

	// A check in words, for the page: what was compared, and how it came out. below: what the drawn circuit is called.
	static text(check, { below }) {
		const { every, inputs, vectors, random, delay, delays, mismatch } = check;
		const drawn = below === this.#as_drawn ? "drawn circuit" : below.toLowerCase();
		if (mismatch) {
			const states = [];
			for (const [name, bit] of Object.entries(mismatch.inputs)) states.push(name + " = " + bit);
			return "With " + states.join(", ") + " its output " + mismatch.output + " is " + mismatch.found + ", and " + mismatch.expected + " as its " + drawn + '.';
		}
		const tried = [];
		if (every === "change") tried.push(inputs === 1 ? "both changes of its input" : "every change of one input in every state of the others");
		if (every === "combination") tried.push("every combination of its " + inputs + " inputs");
		if (vectors) tried.push(vectors === 1 ? "the change of its test vectors" : "the " + vectors + " changes of its test vectors");
		if (random) tried.push(random + " changes at random");
		const last = tried.pop();
		let text = "The same values as its " + drawn + " for " + (tried.length ? tried.join(", ") + " and " : '') + last + '.';
		const time = (value) => Units.format(value, "second", 3);
		if (delay && Math.abs(delay.above - delay.below) < this.#same) text += " Its delays are the same.";
		else if (delay) text += " Its delays differ by at most " + Units.format(Math.abs(delay.above - delay.below), "second", 2) + ": " + delay.input + " to " + delay.output + (delay.to === 'Z' ? " letting go" : delay.to === '1' || delay.to === 'H' ? " rising" : " falling") + ", " + time(delay.above) + " for " + time(delay.below) + '.';
		if (delays) {
			let longest = 0;
			for (const { list } of delays)
				for (const [value] of Object.values(list[0])) longest = Math.max(longest, value);
			text += " Its text gives no delays, so it runs with the longest that were measured in the check, up to " + time(longest) + '.';
		}
		return text;
	}

	// Checks from a file: a copy of those that have the form that the header gives, or null when there is none.
	static clean(given) {
		if (!given || typeof given !== "object") return null;
		const checks = {};
		for (const { key } of this.list) {
			const check = given[key] && typeof given[key] === "object" ? this.#clean_check(given[key]) : null;
			if (check) checks[key] = check;
		}
		return Object.keys(checks).length ? checks : null;
	}


	/////////// Helpers

	// Whether an instance that is set to the gate level runs as its gates (SwitchBlocks.as_gates), found once for each type that is bound.
	static #as_gates(part) {
		if (part.level !== "gate") return false;
		const definition = Parts.types[part.type];
		if (!this.#gated.has(definition)) this.#gated.set(definition, SwitchBlocks.as_gates(Blocks.bound(), part));
		return this.#gated.get(definition);
	}

	// Some names in a sentence: "A, B and C".
	static #listed_words(names) {
		return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0] || '';
	}

	// A level in a sentence, by its key.
	static #as(key) {
		for (const level of this.list)
			if (level.key === key) return level.as;
		return null;
	}

	// Whether there are MOSFETs, other parts of the analog engine, gate-level parts and, among those, ones with a cell of transistors in a block, at any depth.
	static #parts_in(project, block, found = { switches: false, analog: false, logic: false, cells: false }, seen = new Set()) {
		if (seen.has(block.id)) return found;
		seen.add(block.id);
		for (const part of block.parts) {
			const inner = Blocks.of(project, part);
			if (inner) this.#parts_in(project, inner, found, seen);
			else if (Parts.is_logic(part)) {
				found.logic = true;
				if (GateCells.has(part)) found.cells = true;
			}
			else if (Parts.carries(part)) {
				found.analog = true;
				if (SwitchBlocks.is_mosfet(part)) found.switches = true;
			}
		}
		return found;
	}

	// What is wrong with an instance that runs as drawn, where the block says what it does and has nothing drawn in it, a sentence, or null.
	static #undrawn(project, block) {
		return block.behavior && !this.is_drawn(project, block) ? block.name + " has a behavior and nothing drawn in it, so as drawn it does nothing. Set Runs as to Behavior, in its panel." : null;
	}

	// What is not known to be right about a level of a block that an instance runs at, a sentence, or null.
	static #doubt(project, block, key, prints) {
		const drawn = this.is_drawn(project, block) ? this.drawn_label(project, block) : this.#as_drawn;
		const below = drawn === this.#as_drawn ? "its drawn circuit" : "its " + drawn.toLowerCase();
		const as = this.#as(key) || '';
		let level = null;
		for (const one of this.of(project, block))
			if (one.key === key) level = one;
		// Those that cannot run as switches say so themselves (SwitchBlocks.problems).
		if (key === "switch" && (!level || level.problem)) return null;
		// Set to the gate level, one in which no chip hides its gates runs so as it is drawn.
		if (!level && key === "gate" && !this.#parts_in(project, block).analog) return null;
		if (!level) return block.name + " is set to run " + as + ", which it cannot, so it runs as " + below + '.';
		if (level.problem) return block.name + " is set to run " + as + ", and runs as " + below + ": " + level.problem;
		// So does a block whose tables are older than its circuit (GateBlocks.problems).
		if (key === "gate" && block.timing && GateBlocks.print(project, block, prints) !== block.timing.print) return null;
		const { state, check } = this.state(project, block, key, prints);
		if (state === "none") return block.name + " runs " + as + ", which was not checked against " + below + " yet. Check levels, in its panel, does.";
		if (state === "old") return block.name + " runs " + as + ", and was changed since that was checked against " + below + ". Check levels, in its panel, does it again.";
		return state === "failed" ? block.name + " runs " + as + ", which is not the same as " + below + ". " + this.text(check, { below: drawn }) : null;
	}

	// The check that the tool's own library has with this print, or null.
	static #shipped(print) {
		if (!this.#known) {
			this.#known = new Map();
			for (const checks of Object.values(LevelChecks.checks))
				for (const check of Object.values(checks)) this.#known.set(check.print, check);
		}
		return this.#known.get(print) || null;
	}

	static #hashed(timing) {
		if (!this.#hashes.has(timing)) this.#hashes.set(timing, GateBlocks.hash(JSON.stringify(timing)));
		return this.#hashes.get(timing);
	}

	static #rounded(number) {
		return Number(number.toPrecision(4));
	}

	// Puts a measured delay with the others, in the form of a program's (Behavior.js): the longest for each input, output and way.
	static #longest(measured, input, output, to, longest) {
		const key = input + ' ' + output;
		if (!measured.has(key)) measured.set(key, { from: [input], to: [output], list: [{}] });
		const [times] = measured.get(key).list;
		for (const way of to === 'Z' ? ["off_high", "off_low"] : [to === '1' || to === 'H' ? "rise" : "fall"]) {
			const time = Math.max(times[way] ? times[way][0] : 0, this.#rounded(longest));
			times[way] = [time, time];
		}
	}

	// The measured delays as a file gives them back (#clean_check): each entry's times in one order, whichever was seen first.
	static #listed(measured) {
		const listed = [];
		for (const { from, to, list } of measured.values()) {
			const times = {};
			for (const way of this.#changes)
				if (list[0][way]) times[way] = list[0][way];
			listed.push({ from: from, to: to, list: [times] });
		}
		return listed;
	}

	static #clean_check(given) {
		const whole = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;
		const number = (value) => Number.isFinite(value) ? value : null;
		const text = (value) => String(value).slice(0, 80);
		if (typeof given.print !== "string" || typeof given.passed !== "boolean") return null;
		const check = { print: given.print.slice(0, 16), supply: number(given.supply), temperature: number(given.temperature), inputs: whole(given.inputs), every: ["change", "combination"].includes(given.every) ? given.every : null };
		for (const count of ["vectors", "random", "seed", "steps", "compared", "unknown", "open"]) check[count] = whole(given[count]);
		Object.assign(check, { passed: given.passed, delay: null, delays: null, mismatch: null });
		const { delay, delays, mismatch } = given;
		if (delay && typeof delay === "object" && Number.isFinite(delay.below) && Number.isFinite(delay.above)) check.delay = { input: text(delay.input), output: text(delay.output), to: text(delay.to), below: delay.below, above: delay.above };
		if (Array.isArray(delays)) {
			check.delays = [];
			for (const item of delays) {
				if (!item || !Array.isArray(item.from) || !Array.isArray(item.to) || !Array.isArray(item.list) || !item.list[0]) return null;
				const entry = { from: [whole(item.from[0])], to: [whole(item.to[0])], list: [{}] };
				for (const way of this.#changes) {
					const times = item.list[0][way];
					if (Array.isArray(times) && Number.isFinite(times[0]) && times[0] >= 0) entry.list[0][way] = [times[0], times[0]];
				}
				check.delays.push(entry);
			}
		}
		if (mismatch && typeof mismatch === "object") {
			check.mismatch = { inputs: {}, output: text(mismatch.output), expected: text(mismatch.expected), found: text(mismatch.found) };
			for (const [name, bit] of Object.entries(mismatch.inputs || {})) check.mismatch.inputs[text(name)] = text(bit);
		}
		return check.passed || check.mismatch ? check : null;
	}

	// Puts a row of the vectors into the result (test), with what each output has.
	static #compared(result, row, values, time) {
		if (row < 0) return;
		const { table } = result;
		const cells = Vectors.compare(table, row, values);
		result.rows.push({ time: time, cells: cells });
		let failed = false;
		for (const [column, cell] of cells.entries()) {
			if (!cell || cell.ok) continue;
			failed = true;
			if (!result.first) result.first = { row: row, column: column, line: table.rows[row].line, name: table.columns[column].name, expected: Vectors.text(table, column, table.rows[row].cells[column]), found: cell.text, time: time };
		}
		if (failed) result.failed++;
	}

	// What two runs with other pulls say of the outputs that hang on them: Z for one that follows, X for one that is not the same and does not follow either.
	static #either({ outputs }, low, high) {
		if (!low) return high;
		const values = [];
		for (const [index, { input }] of outputs.entries()) {
			const [one, other] = [low[index], high[index]];
			const follows = (one === '0' || one === 'L') && (other === '1' || other === 'H');
			values.push(input < 0 || one === other ? other : follows ? 'Z' : 'X');
		}
		return values;
	}

	/*
		What the test around a block needs to know: { label, below, supply, volts, inputs, outputs }: inputs and outputs: a list of the bits of those pins, in the pins'
		order, [{ name, both }] and [{ name, input, pull }]: both, the place among the pins' bits that work both ways, or -1; input, the place of such a one
		among the inputs, or -1. The definitions that are bound are the test's afterwards.
	*/
	static #around(document, block, key) {
		const { analog } = this.#parts_in(document, block);
		const work = { label: key === null ? this.drawn_label(document, block) : this.label(key), below: this.drawn_label(document, block), supply: this.supply(document, block), volts: analog, inputs: [], outputs: [] };
		if (key !== null) {
			let level = null;
			for (const one of this.of(document, block))
				if (one.key === key) level = one;
			if (!level) throw new Levels.Stopped("It has no such level.");
			if (level.problem) throw new Levels.Stopped(level.problem);
		}
		let both = 0;
		for (const { name, direction } of Blocks.pins(block)) {
			const bus = Buses.parse(name);
			for (const bit of bus ? Buses.members(bus) : [name]) {
				if (direction === "input" || direction === "both") work.inputs.push({ name: bit, both: direction === "both" ? both++ : -1 });
				if (direction === "output" || direction === "both") work.outputs.push({ name: bit, input: direction === "both" ? work.inputs.length - 1 : -1, pull: -1 });
			}
		}
		if (!work.inputs.length) throw new Levels.Stopped("It has no input: give one of its ports the direction Input.");
		if (!work.outputs.length) throw new Levels.Stopped("It has no output: give one of its ports the direction Output.");
		return work;
	}

	/*
		What a check goes through: #around's, with { print, timed, every, directed, random, runs }: timed, whether the level has times of its own to compare; runs: [{ role, steps
		}], role which half of the pins that work both ways is strong.
	*/
	static #setup(project, type, key) {
		const { document, block } = this.#document(project, type);
		if (!this.is_drawn(document, block)) throw new Levels.Stopped("Nothing is drawn in it, so there is nothing to check its behavior against. Its test vectors say whether it is right.");
		const work = Object.assign(this.#around(document, block, key), { print: this.print(document, block, key), timed: true, every: null, directed: 0, random: 0, runs: [] });
		if (key === "behavior") work.timed = Behavior.read(block.behavior, BehaviorBlocks.pins(Blocks.pins(block))).program.delays.length > 0;
		// One pull for each output, but where the pin's own source pulls it.
		let pulls = 0;
		for (const output of work.outputs) {
			output.pull = output.input;
			if (output.input < 0 && work.volts) output.pull = work.inputs.length + pulls++;
		}
		const medium = work.volts ? "volts" : "logic";
		const random = this.#random();
		const count = work.inputs.length;
		const first = [];
		if (count <= this.#every_change[medium]) {
			work.every = "change";
			first.push(this.#tour(count));
		}
		else if (count <= this.most_inputs) {
			work.every = "combination";
			first.push(this.#counted(count));
		}
		const table = block.vectors ? Vectors.read(block.vectors, Blocks.pins(block)) : null;
		if (table && !table.problem) {
			const directed = Vectors.walk(table).slice(0, this.#most_directed[medium] + 1);
			work.directed = directed.length - 1;
			if (work.directed) first.push(directed);
		}
		work.random = this.#random_steps[medium];
		const walk = [[]];
		for (let input = 0; input < count; input++) walk[0].push(random() < 0.5 ? 1 : 0);
		for (let step = 0; step < work.random; step++) {
			const next = walk[step].slice();
			const input = Math.floor(random() * count);
			next[input] = 1 - next[input];
			walk.push(next);
		}
		let ways = 0;
		for (const { both } of work.inputs)
			if (both >= 0) ways++;
		for (let role = 0; role < (ways ? 2 : 1); role++) {
			// The first parts once with each way of the pulls.
			for (const sequence of first)
				for (let way = 0; way < (pulls ? 2 : 1); way++) this.#cut(work.runs, role, sequence, medium, () => new Array(pulls).fill(way));
			this.#cut(work.runs, role, walk, medium, () => {
				const list = [];
				for (let pull = 0; pull < pulls; pull++) list.push(random() < 0.5 ? 1 : 0);
				return list;
			});
		}
		return work;
	}

	// What the test of the vectors goes through: { table, work }, Vectors.read's and #around's.
	static #tested(project, type, key) {
		const { document, block } = this.#document(project, type);
		if (!block.vectors) throw new Levels.Stopped("It has no test vectors yet.");
		const table = Vectors.read(block.vectors, Blocks.pins(block));
		if (table.problem) throw new Levels.Stopped(table.problem, table.line);
		if (key === null && !this.is_drawn(document, block)) throw new Levels.Stopped("Nothing is drawn in it.");
		const work = Object.assign(this.#around(document, block, key), { test: true, times: 1 });
		for (const { input } of work.outputs)
			if (input >= 0 && key === "switch" && work.volts) work.times = 2;
		return { table: table, work: work };
	}

	// Cuts a list of the inputs' bits into runs, each starting where the one before ended, and gives every run its pulls.
	static #cut(runs, role, sequence, medium, pulls) {
		const longest = this.#run_steps[medium];
		for (let start = 0; start < sequence.length - 1; start += longest) {
			const ways = pulls();
			const steps = [];
			for (const bits of sequence.slice(start, start + longest + 1)) steps.push(bits.concat(ways));
			runs.push({ role: role, steps: steps });
		}
	}

	// Every change of one bit in every state of the others, each once: a closed walk over all edges of the cube, both ways (Hierholzer's method: as many edges leave each corner as arrive there).
	static #tour(count) {
		const left = new Array(1 << count).fill(0);
		const path = [0];
		const walk = [];
		while (path.length) {
			const corner = path[path.length - 1];
			if (left[corner] < count) path.push(corner ^ 1 << left[corner]++);
			else walk.push(path.pop());
		}
		return this.#bits(walk.reverse(), count);
	}

	// Every combination, one bit after the other: the reflected binary (Gray) code, and back to its start.
	static #counted(count) {
		const walk = [];
		for (let number = 0; number <= 1 << count; number++) walk.push((number ^ number >> 1) % (1 << count));
		walk[1 << count] = 0;
		return this.#bits(walk, count);
	}

	static #bits(numbers, count) {
		const rows = [];
		for (const number of numbers) {
			const bits = [];
			for (let bit = 0; bit < count; bit++) bits.push(number >> bit & 1);
			rows.push(bits);
		}
		return rows;
	}

	// A repeatable random number from 0 to below 1 (S. K. Park and K. W. Miller, "Random Number Generators: Good Ones Are Hard to Find", Communications of the ACM 31, 1988, p. 1192, with the multiplier 48271 they gave later).
	static #random() {
		let state = this.#seed;
		return () => {
			state = state * 48271 % 2147483647;
			return state / 2147483647;
		};
	}

	// A project of its own for the test, with the block's definition: { document, block, type }. It binds its definitions.
	static #document(project, type) {
		const document = Circuit.empty();
		document.settings.temperature = project.settings.temperature;
		if (project.settings.corner) document.settings.corner = project.settings.corner;
		document.settings.options = project.settings.options;
		document.blocks = project.blocks.slice();
		const own = Blocks.import(document, type);
		Blocks.bind(document.blocks);
		return { document: document, block: Blocks.of(document, { type: own }), type: own };
	}

	// One run, as LevelTest.js takes it.
	static #plan(project, type, key, work, role, steps) {
		const outputs = [];
		for (const { name, pull } of work.outputs) outputs.push({ name: name, pull: pull });
		return { benches: [work.test ? null : this.#bench(project, type, null, work, role), this.#bench(project, type, key, work, role)], steps: steps, inputs: work.inputs.length, outputs: outputs };
	}

	/*
		The test around the block at one level (see the header), as LevelTest.js takes it. Pins that work both ways have
		voltages only where the level can take them there: transistors that run as switches cannot (SwitchBlocks.js), so what
		pulls such a pin is then a resistor of the gate level, of the same size. role: which of them are strong, or, for a test of
		vectors, the run whose pulls it has.
	*/
	static #bench(project, type, key, work, role) {
		const { document, block, type: own } = this.#document(project, type);
		const { supply, volts, test } = work;
		let column = 0;
		const put = (kind, x, y, values, rotation = 0) => {
			const part = Parts.create(kind, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values);
			document.parts.push(part);
			return part;
		};
		const label = (name, x, y) => {
			put("net_label", x, y).name = name;
		};
		// A part between two nets, ground where the second is null.
		const hang = (kind, name, values, other = null) => {
			const x = 1000 + 10 * column++;
			const part = put(kind, x, 0, values, 1);
			const terminals = Parts.terminals(part);
			label(name, terminals[0][0], terminals[0][1]);
			if (terminals.length < 2) return part.id;
			if (other === null) put("ground", terminals[1][0], terminals[1][1]);
			else label(other, terminals[1][0], terminals[1][1]);
			return part.id;
		};
		const instance = put(own, 0, 0);
		instance.level = key || this.drawn;
		const terminals = Parts.terminals(instance);
		// The nets of the block's pins: a pin's place with the prefix N, and a bus's bits after it.
		const nets = new Map();
		for (const [index, { name, direction }] of Blocks.pins(block).entries()) {
			const [x, y] = terminals[index];
			if (direction === "ground") put("ground", x, y);
			else if (direction === "power") label("VCC", x, y);
			else {
				const bus = Buses.parse(name);
				const stem = 'N' + index + '_';
				label(bus ? stem + '[' + (bus.width - 1) + "..0]" : stem, x, y);
				for (const [bit, member] of (bus ? Buses.members(bus) : [name]).entries()) nets.set(member, bus ? stem + bit : stem);
			}
		}
		hang("dc_voltage", "VCC", { voltage: supply });
		for (const name of Gates.roles(document.blocks, block).powers)
			if (name !== "VCC") hang("dc_voltage", name, { voltage: supply });
		const drives = [];
		// Parts whose value the test sets, though they are drawn with a fixed one.
		const pulls = new Set();
		for (const { name, both } of work.inputs) {
			const net = nets.get(name);
			const resistance = test || !volts ? this.#ways[0] : this.#ways[(both + role) % 2];
			if (both < 0) drives.push(volts ? { id: hang("dc_voltage", net, { voltage: 0 }) } : { id: hang("logic_input", net), letters: "01" });
			else if (volts && key !== "switch") {
				const id = hang("dc_voltage", "source of " + net, { voltage: 0 });
				const resistor = hang("resistor", "source of " + net, { resistance: resistance }, net);
				drives.push(test ? { id: id, hold: { id: resistor, resistance: resistance } } : { id: id });
			}
			else if (test && !volts) drives.push({ id: hang("logic_input", net), letters: "01Z" });
			else {
				const id = hang("logic_pull", net, { resistance: resistance });
				pulls.add(id);
				drives.push({ id: id, letters: "LHZ" });
			}
		}
		if (test && volts) hang("dc_voltage", "half the supply", { voltage: supply / 2 });
		for (const { name, input, pull } of work.outputs) {
			const net = nets.get(name);
			if (test) {
				if (!volts) continue;
				if (input >= 0 && key === "switch") {
					hang("logic_pull", net, { resistance: this.#pull, way: role ? "up" : "down" });
					continue;
				}
				hang("capacitor", net, { capacitance: this.#load });
				hang("resistor", "half the supply", { resistance: this.#pull }, net);
			}
			else if (input < 0 && pull >= 0) {
				hang("capacitor", net, { capacitance: this.#load });
				drives.push({ id: hang("dc_voltage", "source of " + net, { voltage: 0 }) });
				hang("resistor", "source of " + net, { resistance: this.#pull }, net);
			}
		}
		// Where to look for what an output has: at the label of its net, on the first part that hangs there, or, for a bit of a bus with nothing on it, at one of its own.
		const at = [];
		const spots = new Map();
		for (const part of document.parts)
			if (part.type === "net_label" && !spots.has(part.name)) spots.set(part.name, [part.x, part.y]);
		for (const { name } of work.outputs) {
			const net = nets.get(name);
			if (spots.has(net)) continue;
			spots.set(net, [1000 + 10 * column++, 0]);
			label(net, ...spots.get(net));
		}
		const compiled = Circuit.compile(document);
		const { errors } = Topology.check(compiled.netlist);
		const problem = errors.length ? errors[0].message : Unwired.fault(compiled);
		if (problem) throw new Levels.Stopped(problem);
		for (const { name } of work.outputs) {
			const [x, y] = spots.get(nets.get(name)) || [null, null];
			const { terms, bits } = x === null ? {} : Circuit.probe_terms(compiled, { id: 'P', kind: "voltage", x: x, y: y });
			if (terms && terms.length) at.push({ node: terms[0].node, net: -1 });
			else at.push({ node: bits ? bits[0].node : -1, net: bits ? bits[0].net : -1 });
			const { node, net } = at[at.length - 1];
			if (node < 0 && net < 0) throw new Levels.Stopped("Nothing is on its output " + name + '.');
		}
		for (const part of compiled.netlist.logic ? compiled.netlist.logic.parts : []) {
			if (pulls.has(part.id)) part.kind = "input";
			// The load of an output without a voltage, on the node of the network that it is: a pin's that works both ways, and every one of a block of gates.
			for (const [index, { input }] of (test || !volts) && part.kind === "switches" ? work.outputs.entries() : []) {
				const node = part.outputs.indexOf(at[index].net);
				if ((input >= 0 || !volts) && node >= 0) part.farads[node] += this.#load;
			}
		}
		const { timing } = block;
		const bench = { netlist: compiled.netlist, options: document.settings.options, supply: supply, low: this.#thresholds[0] * supply, high: this.#thresholds[1] * supply, middle: null, open: test && volts ? [this.#middle[0] * supply, this.#middle[1] * supply] : null, drives: drives, at: at };
		if (timing) {
			Object.assign(bench, { low: Infinity, high: 0, middle: timing.level });
			for (const { low, high } of timing.inputs) {
				bench.low = Math.min(bench.low, low);
				bench.high = Math.max(bench.high, high);
			}
		}
		return bench;
	}

}
