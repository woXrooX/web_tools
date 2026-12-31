/*
	circuit_simulator: the tests of going back in time: what a copy of a run has (Past.js), and that no class of the engine leaves a field of its own out of it; that to look back into a run changes nothing of it, and that a change made in its past gives the run to which the same was done in the first place, to the last bit, with each
	example; where the simulation goes for a time, a number of clocks, a breakpoint or an instruction (look in Simulation.js); a run that had stopped; the room that the past takes; and what the page keeps of it without the DOM: the values of the parts (Rewind.js), what was damaged and which outputs were against each other
	when, the changes of a signal and the words of a memory; and which way the dots of the currents go (Dots.js).
	What the page does with it is for the manual tests (protocol: MANUAL TESTS).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const file_system = require("node:fs");
const path = require("node:path");
const loader = require("./load.js");
const { tools } = require("./draw.js");

function tests(lookup) {
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const parts = lookup("Parts");
	const memories = lookup("Memories");
	const live_class = lookup("LiveMemory");
	const clocks = lookup("Clocks");
	const debugger_class = lookup("Debugger");
	const trace_class = lookup("Trace");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const past_class = lookup("Past");
	const rewind_class = lookup("Rewind");
	const damage = lookup("Damage");
	const contention = lookup("Contention");
	const dots = lookup("Dots");
	const signals = lookup("Signals");
	const logic = lookup("Logic");
	const computers = lookup("ComputerCircuits");
	const { check, same, says, joined, define, cleared, part_of, example } = tools(lookup);

	// A repeatable random number from 0 to below 1.
	const random_from = (seed) => () => {
		seed = seed + 0x6D2B79F5 >>> 0;
		let mixed = Math.imul(seed ^ seed >>> 15, 1 | seed);
		mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
		return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
	};
	const pick = (list, random) => list[Math.floor(random() * list.length)];

	// Where two values differ, in words, or null where all that is in them is the same to the last bit, but for what has one of these names.
	const apart = (one, other, skipped = [], place = "it") => {
		if (typeof one !== "object" || typeof other !== "object" || one === null || other === null) return Object.is(one, other) ? null : place + ": " + one + " and not " + other;
		const listed = Array.isArray(one) || ArrayBuffer.isView(one);
		if (listed && one.length !== other.length) return place + " has " + one.length + " and not " + other.length;
		for (const name of listed ? one.keys() : new Set(Object.keys(one).concat(Object.keys(other)))) {
			if (skipped.includes(name)) continue;
			const found = apart(one[name], other[name], skipped, place + '.' + name);
			if (found) return found;
		}
		return null;
	};
	// What two snapshots of the same moment can differ in: what tells of the computer or of the way there, and what is held against each other through the trace and the memory's words.
	const beside = ["command", "past", "compute_ms", "debug", "memory"];
	// The same, with what a snapshot tells of the time since the one before.
	const told = ["probe_ids", "sample_times", "sample_values", "changes", "passed", "logic"];
	const nets_of = ({ logic }) => logic ? logic.nets : null;
	// The solver's time points from here on, in a list that grows for as long as nobody looks back; note gives what there is to keep of each one.
	const points_of = ({ engine }, note = (time) => time) => {
		const points = [];
		const { on_sample } = engine;
		engine.on_sample = (time) => {
			points.push(note(time));
			on_sample(time);
		};
		return points;
	};

	/*
		A circuit that runs as the page has it run: { compiled, engine, look, columns, trace, plan, memory, live, stops, message, send(command), on(seconds, more), cut(time), look_at(place, budget) }.
		look, columns and trace: Debugger's and Trace's; plan: that of the breakpoints and the trace, or null; memory: the first of its memories, as look has it, watched and its words in live, or null; stops: what the breakpoints stopped it for so far; message: the last snapshot.
		on: runs for so many seconds more, or as an advance with other limits; cut: to a time that the run would go past, as a look goes there; look_at: goes to a place of its past, in pieces of so many milliseconds. past: whether it keeps one. settings: settings.debug. step: its largest step.
	*/
	const begin = (document, { past = true, settings = document.settings.debug || null, step = document.settings.rate / 240 } = {}) => {
		blocks.bind(document.blocks);
		const compiled = circuit.compile(document);
		const probes = [];
		for (const probe of document.probes) probes.push(Object.assign({ id: probe.id }, circuit.probe_terms(compiled, probe)));
		const look = debugger_class.look(document, compiled);
		const { plan, columns } = debugger_class.plan(look, settings);
		const [memory = null] = look.memories;
		const simulation = new simulation_class();
		const run = { compiled: compiled, look: look, columns: columns, trace: new trace_class(look, columns), plan: look.signals.length ? Object.assign({ id: 1 }, plan) : null, memory: memory, live: memory ? new live_class(memory.lanes, memory.words) : null, stops: [], message: null };
		run.send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return;
			// As between two threads, where each array goes over once.
			const { message } = structuredClone({ message: answer.message }, { transfer: answer.transfer });
			if (message.memory) run.live.take(message.memory);
			if (message.type !== "snapshot") return;
			run.message = message;
			if (!message.debug) return;
			run.trace.take(message.debug);
			run.stops.push(...message.debug.hits);
		};
		run.on = (seconds, more = {}) => run.send(Object.assign({ type: "advance", until: run.message.now + seconds, budget: Infinity, max_step: step }, more));
		run.cut = (time) => {
			run.engine.cut(time);
			run.send({ type: "advance", until: time, budget: Infinity });
		};
		run.look_at = (place, budget = Infinity) => {
			run.send({ type: "look", place: place, budget: budget });
			while (!run.message.past.arrived) run.send({ type: "look", budget: budget });
		};
		const clock = clocks.source(document, clocks.chosen(document, clocks.list(document, compiled)));
		run.send({ type: "load", netlist: compiled.netlist, options: document.settings.options, max_step: step, probes: probes, limits: circuit.limits(compiled, document), clock: clock, debug: run.plan, past: past });
		run.engine = simulation.engine;
		if (memory) run.send({ type: "memory", lanes: memory.lanes });
		return run;
	};

	// What was noted of a run's clocks and instructions, and the words of its memory.
	const noted = ({ trace, live }) => {
		const rows = [];
		for (let place = 0; place < trace.length; place++) {
			const row = [trace.clock(place)];
			for (const column of trace.columns.keys()) row.push(trace.bits(place, column));
			rows.push(row);
		}
		return { rows: rows, instructions: trace.instructions, finished: trace.finished, kinds: Array.from(trace.kinds), drivers: trace.drivers, words: live ? [live.values, live.unknowns] : null };
	};

	/*
		What somebody can do to a circuit while it runs, at random: a switch moved, a resistor of another value, or a word of its memory written by hand, a command without its time; or null for a circuit with nothing of the kind. netlist: its elements are changed with it.
	*/
	const change_of = ({ compiled, memory }, random) => {
		const [switches, resistors, kinds] = [[], [], []];
		for (const element of compiled.netlist.elements) {
			if (element.kind === "switch") switches.push(element);
			if (element.kind === "resistor") resistors.push(element);
		}
		if (switches.length) kinds.push("switch");
		if (resistors.length) kinds.push("resistor");
		if (memory) kinds.push("word");
		const kind = pick(kinds, random);
		if (kind === "switch") {
			const element = pick(switches, random);
			element.closed = !element.closed;
			return { type: "switch", id: element.id, closed: element.closed };
		}
		if (kind === "resistor") {
			const element = pick(resistors, random);
			element.resistance *= 1 + random() / 10;
			return { type: "values", changes: [{ id: element.id, values: { resistance: element.resistance } }] };
		}
		if (kind === "word") {
			const word = Math.floor(random() * Math.min(memory.words, 16));
			const words = memories.blank({ words: word + 1, start: null });
			[words.values[word], words.known[word]] = [Math.floor(random() * 2 ** Math.min(memory.width, 16)), 1];
			return { type: "values", changes: memories.pokes(memory.lanes, words, [word]) };
		}
		return null;
	};

	// Whether something holds for all of a list, [what, found], found null where it does: the first that it does not hold for, or how many there are.
	const all = (label, rows) => {
		for (const [what, found] of rows)
			if (found !== null) return check(label, false, what + ": " + found, "all " + rows.length);
		return check(label, rows.length > 0, rows.length, "all " + rows.length);
	};

	return [
		{
			id: "past_fields",
			group: "Going back in time",
			title: "Nothing of a run is left out",
			about: "A copy of a run has what is in every object of it, but the fields that a class keeps to itself are only seen where the class gives them (privates). One that is forgotten would make the past wrong without a word. So each class of the engine's files is read here: it gives every such field and takes back the same ones, in the same order, unless its objects are no part of a run. And every example runs, and whatever a copy came upon is of one of these classes, or of a kind that Past.js can copy.",
			run: () => {
				const checks = [];
				// These watch a run or work beside it.
				const outside = ["Readings", "Ratings", "SolveNotes", "SmallSignal", "Recording", "SwitchTest", "Breakpoints", "Past", "Simulation"];
				const [given, wrong, unused] = [new Set(), [], new Set(outside)];
				for (const file of loader.engine_files)
					for (const [, name, parent = null, body] of file_system.readFileSync(path.join(__dirname, "..", file), "utf8").matchAll(/^class (\w+)(?: extends (\w+))? \{$([\s\S]*?)^\}$/gm)) {
						const own = [];
						for (const [, field] of body.matchAll(/^\t#(\w+)(?: =|;)/gm)) own.push("this.#" + field);
						unused.delete(own.length ? name : null);
						if (outside.includes(name)) continue;
						if (parent) wrong.push(name + " extends " + parent + ", whose fields nobody asked for here");
						given.add(name);
						if (!own.length) continue;
						const [, gives = "nothing"] = /^\tget privates\(\) \{\n\t\treturn \[(.*)\];\n\t\}$/m.exec(body) || [];
						const [, takes = "nothing"] = /^\tset privates\(values\) \{\n\t\t\[(.*)\] = values;\n\t\}$/m.exec(body) || [];
						if (gives.split(", ").sort().join() !== own.sort().join()) wrong.push(name + " gives " + gives + " and has " + own.join(", "));
						if (gives !== takes) wrong.push(name + " gives " + gives + " and takes " + takes);
					}
				checks.push(same("Classes that leave a field out", wrong.join("; ") || "none", "none"), check("Classes of the engine", given.size > 34, given.size, "> 34"), same("Named here as no part of a run, and without such a field", Array.from(unused).join() || "none", "none"));

				const lists = [Array, Map, Set, Float64Array, Int32Array, Uint32Array, Uint8Array, Uint16Array, Int8Array, Int16Array, Float32Array];
				const [strange, met] = [new Set(), new Set()];
				const { take } = past_class.prototype;
				past_class.prototype.take = function (...values) {
					const moment = take.apply(this, values);
					for (const object of moment.objects) {
						const { constructor, privates = null } = object;
						if (given.has(constructor.name) && lookup(constructor.name) === constructor) met.add(constructor.name);
						else if (constructor !== Object && !lists.includes(constructor)) strange.add(constructor.name);
						else if (privates) strange.add("one of a kind of its own with privates");
					}
					return moment;
				};
				try {
					for (const { id } of circuit.examples) {
						const { document } = example(id);
						const run = begin(document);
						run.on(document.settings.rate / 60);
						run.look_at({ time: 0 });
					}
				}
				finally {
					past_class.prototype.take = take;
				}
				checks.push(same("Kinds of objects in the examples that nobody copies", Array.from(strange).join(", ") || "none", "none"), check("Classes of the engine in the examples", met.size > 30, met.size, "> 30"));
				return checks;
			}
		},
		{
			id: "past_examples",
			group: "Going back in time",
			title: "Looking back changes nothing, and a change in the past is as if made at first",
			about: "Every example runs three times, with the same switches moved, the same resistors changed, the same words written into a memory by hand and the same changes of its pace, at random. The first run is looked back into: at each of its earlier snapshots, in any order, it is what it was then; from one of them it goes along to its end; and there it goes on as the second run, which nobody looked back into. Then something is changed at a moment of its past, and it goes on from there as the third run, to which the same was done when it was at that moment. All that a snapshot of two of these runs tells is held against each other, to the last bit: voltages, currents, nets, clock, probes, changes and the engine's counts; and with them the trace of the debugger, its stops and the words of a memory.",
			run: () => {
				const [views, ends, notes, places, others] = [[], [], [], [], []];
				for (const [index, { id }] of circuit.examples.entries()) {
					const random = random_from(index);
					const { document } = example(id);
					const { rate } = document.settings;
					const [run, twin] = [begin(document), begin(document, { past: false })];
					// All that was sent to it, and the snapshot after each stretch.
					const [sent, had] = [[], [run.message]];
					const both = (other, command) => {
						sent.push(command);
						run.send(run.message.past.view && command.type !== "advance" ? Object.assign({ view: run.message.past.view }, command) : command);
						other.send(command);
					};
					let step = rate / 240;
					const stretch = (other) => {
						// How fast a circuit runs can be changed on the way.
						if (random() < 0.2) step = rate / pick([120, 240, 480], random);
						both(other, { type: "advance", until: run.message.now + rate / 60 * (0.3 + random()), budget: Infinity, max_step: step });
					};
					const act = (other, waits) => {
						const change = change_of(run, random);
						if (change) both(other, Object.assign(change, { waits: waits }));
						return change !== null;
					};
					for (let count = 0; count < 8; count++) {
						// One that waits acts at the end of the next stretch. The last stretch has none, as the change in the past comes into it.
						if (random() < 0.4) act(twin, count < 7 && random() < 0.5);
						stretch(twin);
						had.push(run.message);
					}
					const order = [];
					for (const place of had.keys()) order.splice(Math.floor(random() * (order.length + 1)), 0, place);
					for (const place of order.slice(0, 5)) {
						run.look_at({ time: had[place].now }, random() < 0.5 ? Infinity : 2);
						// What was changed before the first stretch is so from the start on. Where a change that waited came at the very end of a stretch, what shows is the moment just before it.
						if (run.message.past.acts !== had[place].past.acts) continue;
						const [shown, then] = [run.message, had[place]];
						views.push([id + " at " + then.now + " s", apart(shown, then, beside.concat(told)) || apart(nets_of(shown), nets_of(then))]);
					}
					while (run.message.past.view) run.on(Infinity);
					const last = sent.length - 1;
					for (let count = 0; count < 2; count++) {
						stretch(twin);
						ends.push([id, apart(run.message, twin.message, beside)]);
					}
					notes.push([id, apart(noted(run), noted(twin))]);

					// A moment in the last of the eight stretches, and the third run at it.
					const [before, after] = had.slice(-2);
					run.look_at({ time: before.now + (after.now - before.now) * random() }, random() < 0.5 ? Infinity : 2);
					const { now, clock, past: { view } } = run.message;
					const third = begin(document, { past: false });
					for (const command of sent.slice(0, last)) third.send(command);
					third.send(Object.assign({}, sent[last], { until: view.at }));
					if (view.deed) third.cut(view.deed.time);
					places.push([id + " at " + now + " s", apart(run.message, third.message, beside.concat(told)) || apart(nets_of(run.message), nets_of(third.message))]);
					// Not every circuit has something to change: then it is the past still.
					if (!act(third, random() < 0.5)) continue;
					run.trace.cut(clock ? clock.last : null);
					run.stops = [];
					third.stops = [];
					for (let count = 0; count < 3; count++) {
						stretch(third);
						const [one, other] = [run.message, third.message];
						// The first snapshot begins with the point that was shown and with each bit's value; and what passed a rating before is told again. A chip whose memory is watched from another moment on is worked out once more there (Logic.watch_memory).
						const skipped = beside.concat("passed", "evaluations", count ? [] : ["sample_times", "sample_values", "changes"]);
						others.push([id, apart(one, other, skipped) || apart(one.stats, other.stats, ["compute_ms"]) || (count ? null : apart(one.sample_times, Float64Array.of(now, ...other.sample_times), [], "the times") || apart(one.sample_values.slice(one.probe_ids.length), other.sample_values, [], "the probes"))]);
					}
					others.push([id, apart(noted(run), noted(third)) || apart(run.stops, third.stops, [], "the stops")]);
				}
				return [check("Earlier moments", views.length > 200, views.length, "> 200"), all("Those that are what they were", views), all("Stretches after the end, as of the run that nobody looked back into", ends), all("Traces and memories there", notes), all("Moments to change something at, as of the third run", places), all("Stretches after the change, with their traces and memories", others)];
			}
		},
		{
			id: "past_again",
			group: "Going back in time",
			title: "Changed in its past, and then in the past of that",
			about: "Six examples run for a while. Then somebody goes back to a time, changes something and lets the run go on, and does so again and again, four times in all, each time in the past of what the last change made of it. In the end each moment that is still part of the run is what it was when it showed: the snapshots on the way, and the moments at which something was changed, just before that. No copy is kept here but the first, so each look goes over all that was done to the run, from its start; and what the run itself was led through there does not count as a way of the look's own.",
			run: () => {
				const [shown, after, once] = [[], [], []];
				const { apart: pauses } = past_class;
				past_class.apart = { on: Infinity, again: Infinity };
				try {
					for (const [index, id] of ["chips", "mixed_signal", "flipflop", "stepper", "clock", "relay"].entries()) {
						const random = random_from(index);
						const { document } = example(id);
						const run = begin(document);
						let [had, changed] = [[], []];
						const on = () => {
							for (let count = 0; count < 4; count++) {
								run.on(document.settings.rate / 60 * (0.3 + random()));
								had.push(run.message);
							}
						};
						on();
						for (let count = 0; count < 4; count++) {
							const { now } = run.message;
							run.look_at({ time: now * (0.4 + 0.5 * random()) });
							const { message } = run;
							const [before, times] = [[], []];
							for (const one of had)
								if (one.now < message.now) before.push(one);
							for (const time of changed)
								if (time < message.now) times.push(time);
							had = before.concat(message);
							changed = times.concat(message.now);
							run.send(Object.assign(change_of(run, random), { view: message.past.view }));
							on();
						}
						for (const then of had.slice(0, -1)) {
							run.look_at({ time: then.now });
							shown.push([id + " at " + then.now + " s", apart(run.message, then, beside.concat(told, "rested")) || apart([nets_of(run.message), run.message.past.acts], [nets_of(then), then.past.acts])]);
							let last = 0;
							for (const time of changed)
								if (time < then.now) last = time;
							const { at } = run.message.past.view;
							after.push([id + " at " + then.now + " s", at >= last ? null : "from " + at + ", before the change at " + last]);
						}
						once.push([id, apart(run.message.past.first, { now: 0, count: 0 }) || (had.length > 8 ? null : "only " + had.length)]);
					}
				}
				finally {
					past_class.apart = pauses;
				}
				return [all("Moments that are what they were", shown), all("From after the last change before them on", after), all("Runs that were changed four times", once)];
			}
		},
		{
			id: "past_drag",
			group: "Going back in time",
			title: "A slider dragged through the past",
			about: "A hand on the slider asks for one place after the other, before the last one was found. Nine examples run for a while, with things changed on the way, and are then dragged through: back and forth by time and from clock to clock, and to and fro at random. Now and then the hand rests and the run goes along from there, or the breakpoints are given anew. A search has only some time points to go for each place, the same ones on every computer, as the clock that it asks goes on by one each time here. While the hand goes on something shows again and again, and it lies between what showed before and the place that is asked for by then. It is the run as it was there: what a search for that moment alone finds, to the last bit, with its nets, clock, memory and drivers of the bus. Where the hand rests it is at the place that a search in one go finds, and along the run from there, or where something is changed there, the next breakpoint is the same one, too. No search takes many more time points than it has to. After all that the run goes on like one that nobody looked back into.",
			run: () => {
				const [between, right, places, along, far, ends, others] = [[], [], [], [], [], [], []];
				let least = Infinity;
				// Where all that somebody sees of two snapshots differs. What drives a bus is told by places in a list that goes with the way there.
				const unlike = (one, other, skipped = []) => {
					const seen = [];
					for (const { debug, past, logic: gates, clock } of [one, other]) {
						const holders = [];
						for (const place of debug ? debug.now : []) holders.push(debug.holders[place]);
						seen.push({ view: past.view, acts: past.acts, nets: nets_of({ logic: gates }), clock: clock, holders: holders, hits: debug ? debug.hits : null });
					}
					return apart(one, other, ["command", "past", "compute_ms", "debug", "clock"].concat(told)) || apart(seen[0], seen[1], skipped);
				};
				const { apart: pauses } = past_class;
				let ticks = 0;
				performance.now = () => ++ticks;
				past_class.apart = { on: 40, again: 20 };
				try {
					for (const [index, [id, seconds, ...points]] of [
						["scope", 2e-3], ["mixed_signal", 5e-6], ["flipflop", 1, "X1.Q changes"], ["contention", 5, "SHARED changes"], ["stepper", 0.9, "QB changes"], ["glitches", 12e-6, "Q changes"], ["going_back", 5, "COUNT changes"], ["eeprom", 5, "X1.QA changes"], ["computer", 0.6, "CONTROL.OPCODE changes", "MEMORY is written"]
					].entries()) {
						const random = random_from(index);
						const { document } = example(id);
						const [stretch, step] = [seconds / 20, document.settings.rate / 60];
						const breakpoints = [];
						for (const point of points) breakpoints.push({ text: point, always: id === "flipflop" });
						const settings = { breakpoints: breakpoints, watch: [] };
						const [run, twin] = [begin(document, { settings: settings }), begin(document, { settings: settings })];
						const both = (command) => {
							for (const one of [run, twin]) one.send(command);
						};
						for (let count = 0; count < 20; count++) {
							const change = random() < 0.3 ? change_of(run, random) : null;
							if (change) both(change);
							const until = run.message.now + 2 * stretch * random();
							while (run.message.now < until) both({ type: "advance", until: until, budget: 1e6, max_step: step });
						}
						const { now: end, clock } = run.message;
						const [pictures, stands] = [[], []];
						let looked = 0;
						let shown = end;
						// Asks for a place, or for null goes on to the last one that was asked for.
						const look = (place, wanted = place) => {
							run.send(Object.assign({ type: "look", budget: 1 + 12 * random() }, place && { place: place }));
							const { message } = run;
							if (!message.past.view) return;
							pictures.push({ message: message, place: wanted, before: shown });
							shown = message.now;
							if (place && !message.past.arrived) looked++;
						};
						const rest = (place) => {
							while (!run.message.past.arrived) look(null, place);
							run.on(stretch);
							stands.push({ place: place, after: run.message });
							shown = run.message.now;
						};
						const drag = (asked) => {
							for (const [at, place] of asked.entries()) {
								const other = random() < 0.05;
								if (other) run.send({ type: "debug", plan: run.plan });
								look(place);
								if (other || random() < 0.05 || at === asked.length - 1) rest(place);
							}
						};
						const [back, forth, around, clocks_back, clocks_forth] = [[], [], [], [], []];
						for (let part = 0.99; part > 0.1; part -= 0.01) back.push({ time: end * part });
						for (let part = 0.1; part < 0.9; part += 0.01) forth.push({ time: end * part });
						for (let count = 0; count < 40; count++) around.push({ time: end * random() });
						for (const asked of [back, forth, around]) drag(asked);
						if (clock && clock.count > 3) {
							for (let number = clock.count - 1; number >= 0; number--) clocks_back.push({ clock: number });
							for (let number = 1; number < clock.count; number++) clocks_forth.push({ clock: number });
							for (const asked of [clocks_back, clocks_forth]) drag(asked);
						}
						least = Math.min(least, looked);

						// Each place looked for in one go, once.
						const known = new Map();
						const at = (place) => {
							const name = JSON.stringify(place);
							if (!known.has(name)) {
								run.look_at(place);
								known.set(name, run.message);
							}
							return known.get(name);
						};
						for (const { message, place, before } of pictures) {
							const [{ now, past: { arrived, view } }, direct] = [message, at(place)];
							between.push([id + " at " + now + " s", (now - before) * (direct.now - now) >= 0 ? null : "from " + before + " to " + direct.now]);
							run.look_at({ view: view });
							// A place that was reached may be the end of so many clocks.
							right.push([id + " at " + now + " s", unlike(message, run.message, arrived ? ["rested"] : [])]);
							if (arrived) places.push([id + " at " + JSON.stringify(place), unlike(message, direct)]);
						}
						for (const { place, after } of stands) {
							run.look_at(place);
							run.on(stretch);
							along.push([id + " from " + JSON.stringify(place), unlike(after, run.message)]);
						}
						// How many time points a search takes from the present; from one on its way to somewhere far before the place; and in all from one that was more than half on its way to another place right before it.
						const spent = [];
						for (const [start, share] of [[Infinity, 0], [end / 3, 0], [end * 0.899, 0.6]]) {
							run.look_at({ time: Infinity });
							const from = ticks;
							run.send({ type: "look", place: { time: start }, budget: share ? share * spent[0] : 5 });
							const went = ticks - from;
							run.look_at({ time: end * 0.9 });
							spent.push(ticks - from - (share ? 0 : went));
						}
						const [once, beyond, before] = spent;
						far.push([id, beyond <= once + 5 && before <= 1.3 * once + 5 ? null : spent.join(", ")]);
						while (run.message.past.view) run.on(Infinity);
						for (const command of [{ type: "debug", plan: run.plan }, { type: "advance", until: twin.message.now + stretch, budget: Infinity, max_step: step }]) both(command);
						ends.push([id, apart(run.message, twin.message, beside)]);

						// The other run is looked back into in one go, and in both something is done there. The breakpoints that go on with it have to have seen the clock's last edge, also where a search for the next clock had begun after it, or where they came once that had gone by it.
						for (let number = clock && points.length ? run.message.clock.count - 2 : 0; number > 1; number--) {
							look({ clock: number + 1 });
							while (!run.message.past.arrived && run.message.clock.count < number) look(null, { clock: number + 1 });
							if (number % 2) run.send({ type: "debug", plan: run.plan });
							look({ clock: number });
							while (!run.message.past.arrived) look(null, { clock: number });
							twin.look_at({ clock: number });
							for (const one of [run, twin]) {
								one.stops = [];
								one.send({ type: "values", changes: [], view: one.message.past.view });
								one.on(clock.period);
							}
							others.push([id + " from clock " + number, apart([run.message.now, run.message.clock, nets_of(run.message), run.stops], [twin.message.now, twin.message.clock, nets_of(twin.message), twin.stops], [], "time, clock, nets or stops")]);
						}
					}
				}
				finally {
					delete performance.now;
					past_class.apart = pauses;
				}
				return [check("Shown while the hand goes on, in each circuit at the least", least >= 10, least, ">= 10"), all("Between what showed and the place", between), all("As the run was there", right), all("Places that were reached, as looked for in one go", places), all("Along the run from where the hand rests", along), all("As few time points as it takes", far), all("Stretches after the end", ends), all("From where something was done in the past to the next stop", others)];
			}
		},
		{
			id: "past_copies",
			group: "Going back in time",
			title: "What a copy has, and what comes back from it",
			about: "Minus 0 and what is no number, lists that grow and shrink, sets, maps, fields that come and go, a field that a class keeps to itself, and two objects that know each other: put back, each has again what it had at either of three moments, the names of its fields in the order that they had, and is the same object as ever. An object with the same in it as at the moment before shares that one's copy.",
			run: () => {
				const checks = [];
				class Kept {
					shown = 1;
					#hidden = [1, 2];

					get privates() {
						return [this.#hidden];
					}

					set privates(values) {
						[this.#hidden] = values;
					}

					get all() {
						return this.#hidden.join();
					}

					change() {
						this.#hidden = this.#hidden.concat(++this.shown);
					}
				}
				const kept = new Kept();
				const other = { name: "other" };
				const state = { numbers: Float64Array.of(1, -0, NaN, Infinity), still: Uint8Array.of(1, 2), zero: Float64Array.of(0), list: [1, "two", null], set: new Set([3, other]), map: new Map([['a', 1], [other, kept]]), other: other, kept: kept, first: true };
				other.state = state;
				const named = (one) => one === other ? "the other" : one === kept ? "the kept" : one;
				// All that is in it, without its rings.
				const seen = () => {
					const [set, map] = [[], []];
					for (const one of state.set) set.push(named(one));
					for (const [key, value] of state.map) map.push([named(key), named(value)]);
					return { numbers: state.numbers.slice(), zero: state.zero[0], list: state.list.slice(), set: set, map: map, names: Object.keys(state), inner: JSON.stringify(state.inner), first: state.first, last: state.last, hidden: kept.all, shown: kept.shown, name: other.name, rings: other.state === state && state.other === other && state.kept === kept };
				};
				const past = new past_class();
				const had = [seen()];
				past.take([state, 7, null], 0, 0);
				state.numbers.set([0, 0, 5, NaN]);
				state.zero[0] = -0;
				state.list.push(4, 5);
				state.set.delete(3);
				state.map.set('b', 2);
				state.map.delete(other);
				state.inner = { deep: [1, 2] };
				delete state.first;
				state.last = 1;
				kept.change();
				other.name = "changed";
				had.push(seen());
				past.note(0.5, { type: "land", time: 1 });
				past.take([state, 8, null], 1, 1);
				state.list.length = 1;
				state.inner.deep.push(3);
				state.first = false;
				kept.change();
				had.push(seen());
				past.take([state, 9, null], 2, 1);
				for (const place of [0, 2, 1, 0, 1, 2]) {
					const values = past.put(past.moments[place]);
					checks.push(same("Moment " + place + ", put back", apart(seen(), had[place]) || "as it was", "as it was"));
					if (values[0] !== state || values[1] !== 7 + place) checks.push(same("Its values", values.slice(1).join(), 7 + place + ','));
				}
				const [first, second] = past.moments;
				const still = [first.objects.indexOf(state.still), second.objects.indexOf(state.still)];
				checks.push(check("What stayed the same shares its copy", first.copies[still[0]] === second.copies[still[1]], first.copies[still[0]] === second.copies[still[1]], "true"), check("What changed does not", first.copies[first.objects.indexOf(state.numbers)] !== second.copies[second.objects.indexOf(state.numbers)], "another", "another"));

				// The list of what was done, and which moment comes before a time.
				checks.push(same("Moments before a time", [past.before(0).now, past.before(0.9).now, past.before(1).now, past.before(9).now, past.before(9, 1).now].join(), "0,0,0,2,0"));
				past.note(0.2, { type: "land", time: 3 });
				checks.push(same("Nothing is done before what was done last", past.deeds[1].at, 0.5));
				past.drop(0);
				checks.push(same("Without the first deed, moments that had it", past.moments.length + ", deeds " + past.deeds.length + ", " + past.deeds[0].time, "1, deeds 1, 3"));
				past.take([state, 9, null], 2, 1);
				past.take([state, 9, null], 3, 1);
				past.cut(2, 1);
				checks.push(same("Cut at a time", past.moments.length + " moments, the last at " + past.moments[1].now, "2 moments, the last at 2"));
				past.note(2, { type: "land", time: 4 });
				past.take([state, 9, null], 2, 1);
				const { length } = past.moments;
				past.cut(2, 1);
				checks.push(same("The moment after another deed at that time, and cut before that deed", length + ", " + past.moments.length + " with " + past.moments[past.moments.length - 1].done, "3, 2 with 1"));
				return checks;
			}
		},
		{
			id: "past_room",
			group: "Going back in time",
			title: "The room that the past takes",
			about: "A run of 5,000 stretches, each with a moment of 8 kB of its own, where 1 MB is allowed. It takes no more; the start and the last moment stay; and the others are the farther apart the farther they are from where one looks: no gap is more than twice as long as the one that makes the best of the room there, which grows with the distance to the power of three quarters. After a look at a place long ago the moments near there are close together too. What is put back is what was then.",
			run: () => {
				const checks = [];
				const { most } = past_class;
				past_class.most = 1e6;
				try {
					const [past, state] = [new past_class(), { numbers: new Float64Array(1000) }];
					let largest = 0;
					const step = (now) => {
						state.numbers.fill(now);
						past.spent += 1;
						const before = past.moments.length;
						past.take([state], now, 0);
						let bytes = 0;
						for (const moment of past.moments) bytes += moment.bytes;
						largest = Math.max(largest, bytes);
						return past.moments.length > before;
					};
					for (let now = 0; now < 5000; now++) step(now);
					const { moments } = past;
					checks.push(check("The most that it took, in bytes", largest <= 1e6, largest, "<= 1000000"), check("Moments that stay", moments.length > 110, moments.length, "> 110"), same("The first and the last", moments[0].now + ", " + moments[moments.length - 1].now, "0, 4999"));
					// Where the gaps grow with the distance d to the power of 3/4 and are as many as there is room for, one is 4 (5000 d³)^(1/4) / n long.
					let worst = 0;
					for (let at = 1; at < moments.length; at++) {
						const distance = 5000 - moments[at - 1].now;
						worst = Math.max(worst, (moments[at].now - moments[at - 1].now) / Math.max(1, 4 * (5000 * distance ** 3) ** 0.25 / moments.length));
					}
					checks.push(check("The longest gap, by the best one there", worst <= 2, worst.toFixed(2), "<= 2"));
					let wrong = 0;
					for (const moment of moments.slice()) {
						past.put(moment);
						for (const number of state.numbers)
							if (number !== moment.now) wrong++;
					}
					checks.push(same("Numbers that are not what they were", wrong, 0));

					// Somebody looks at 1,000: the run goes over what came before, and takes moments on the way.
					past.put(past.before(1000));
					for (let now = past.before(1000).now + 1; now <= 1000; now++) step(now);
					let near = 0;
					for (const { now } of past.moments)
						if (now > 990 && now <= 1000) near++;
					checks.push(check("Moments of the last ten stretches before a place that somebody looks at", near >= 5, near, ">= 5"), same("The first and the last then", past.moments[0].now + ", " + past.moments[past.moments.length - 1].now, "0, 4999"));
				}
				finally {
					past_class.most = most;
				}
				return checks;
			}
		},
		{
			id: "past_places",
			group: "Going back in time",
			title: "To a time, to the picosecond, and to a number of clocks",
			about: "The example with the glitches, a ripple counter at 1 MHz, looked back into: at any time, and one picosecond before each change that its probes told of and at it, each probed net has what it had then, so a pulse of 18.4 ns shows. After a number of clocks it is as a run of so many clocks ends: at the same time, with the same nets. A look at a time soon after an edge, where the run takes many short steps, goes by all of these up to the last one before that time. At the run's own time points it shows what was there, to the last bit, also where a 555 flips. A circuit without logic shows the first of its time points that is not before the time. At the time of a change what shows is the moment before it, also where a copy was taken right after it. Where the time for a search is over it goes on in the next piece, to the same place; and a place that is not before the end of the run is the present.",
			run: () => {
				const checks = [];
				const { document } = example("glitches");
				const run = begin(document);
				// What each bit that a probe reads told: { net, times, values }.
				const bits = new Map();
				for (const [index, probe] of document.probes.entries())
					for (const [bit, { net }] of (circuit.probe_terms(run.compiled, probe).bits || []).entries()) bits.set(index + ' ' + bit, { net: net, times: [], values: [] });
				const moments = new Set();
				while (run.message.now < 20e-6) {
					run.on(0.7e-6);
					const { times, probes, bits: places, values } = run.message.changes;
					for (let at = 0; at < times.length; at++) {
						const { times: list, values: given } = bits.get(probes[at] + ' ' + places[at]);
						list.push(times[at]);
						given.push(values[at]);
						if (times[at] < run.message.now && times[at] > 0) moments.add(times[at]);
					}
				}
				const random = random_from(1);
				const times = [];
				for (const time of moments) times.push(time - 1e-12, time);
				for (let count = 0; count < 50; count++) times.push(random() * run.message.past.last.now);
				const [rows, exact] = [[], []];
				for (const time of times) {
					run.look_at({ time: time });
					exact.push([time + " s", run.message.now === time ? null : "shows " + run.message.now]);
					for (const { net, times: list, values } of bits.values()) {
						let had = null;
						for (let at = 0; at < list.length && list[at] <= time; at++) had = values[at];
						if (had !== null) rows.push(["net " + net + " at " + time + " s", apart(run.message.logic.nets[net], had)]);
					}
				}
				checks.push(check("Changes that were told", moments.size > 60, moments.size, "> 60"), all("Times that show exactly", exact), all("Nets that have what they had", rows));

				const stepped = begin(document, { past: false });
				const steps = [];
				for (let count = 1; count <= 18; count++) {
					stepped.send({ type: "advance", until: Infinity, budget: Infinity, clocks: count, pass: count });
					const { now, clock } = stepped.message;
					steps.splice(Math.floor(random() * steps.length), 0, { count: count, now: now, nets: nets_of(stepped.message), last: clock.last });
				}
				const after = [];
				for (const { count, now, nets, last } of steps) {
					run.look_at({ clock: count });
					after.push([count + " clocks", apart({ now: run.message.now, count: run.message.clock.count, last: run.message.clock.last }, { now: now, count: count, last: last }) || apart(nets_of(run.message), nets)]);
				}
				checks.push(all("Numbers of clocks that show as a run of so many ends", after));
				run.look_at({ clock: 0 });
				checks.push(same("After no clock", run.message.now + " s, " + run.message.clock.count, "0 s, 0"));

				// In pieces of 50 µs.
				const [whole, pieces] = [[], []];
				for (const place of [{ time: 13.3e-6 }, { clock: 9 }]) {
					run.look_at(place);
					whole.push(run.message);
					run.look_at({ time: 0 });
					run.send({ type: "look", place: place, budget: 0.05 });
					let count = 1;
					while (!run.message.past.arrived) {
						run.send({ type: "look", budget: 0.05 });
						count++;
					}
					pieces.push([JSON.stringify(place) + " in " + count + " pieces", count < 3 ? "too few" : apart(run.message, whole[whole.length - 1], beside)]);
				}
				checks.push(all("Searches in pieces that come to the same place", pieces));
				for (const place of [{ time: Infinity }, { time: run.message.past.last.now }, { clock: run.message.past.last.count }, { clock: 1e6 }]) {
					run.look_at({ time: 1e-6 });
					run.look_at(place);
					checks.push(same("Is the present: " + JSON.stringify(place), run.message.past.view === null && run.message.now === run.message.past.last.now, true));
				}

				const analog = example("scope").document;
				const smooth = begin(analog);
				const { terms } = circuit.probe_terms(smooth.compiled, analog.probes[0]);
				const [points, values] = [[], []];
				for (let count = 0; count < 20; count++) {
					smooth.on(analog.settings.rate / 60);
					points.push(...smooth.message.sample_times);
					values.push(...smooth.message.sample_values);
				}
				const found = [];
				for (let count = 0; count < 40; count++) {
					const time = random() * smooth.message.past.last.now;
					smooth.look_at({ time: time });
					let at = 0;
					while (points[at] < time) at++;
					found.push([time + " s", apart(smooth.message.now, points[at]) || apart(circuit.probe_value(terms, smooth.message.voltages, smooth.message.measurements), values[at * analog.probes.length])]);
				}
				checks.push(all("Without logic: the first time point from there on, and what its probe had", found));

				// A button is pressed and let go: after each of these edges the run finds its way only in many short steps. A look at a time soon after one goes by all of them too, and only the step from the last one before that time ends there.
				const { document: gates } = example("flipflop");
				const [edged, largest] = [begin(gates), gates.settings.rate / 240];
				const [had, edges, landings] = [[], [], []];
				for (let count = 0; count < 12; count++) {
					edged.on(4.7 * largest);
					had.push(...edged.message.sample_times);
					edges.push(edged.message.now);
					edged.send({ type: "switch", id: "S1", closed: count % 2 === 0 });
				}
				for (const edge of edges.slice(0, -1)) {
					const time = edge + 0.2 * largest;
					edged.look_at({ time: time });
					const { view } = edged.message.past;
					let [short, last] = [0, null];
					for (const point of had) {
						if (point >= time) break;
						if (point > edge) short++;
						last = point;
					}
					landings.push([time + " s", short < 10 ? "after " + short + " short steps" : apart([view.at, view.deed.time], [last, time], [], "from and to")]);
				}
				checks.push(all("With logic, soon after an edge: looks that go by the run's own time points", landings));

				// A 555 flips: there the run tries longer steps than it can take, and then goes on in many short ones. At each of its time points a look has what was there.
				const { document: flips } = example("chips");
				const flipped = begin(flips);
				const { engine } = flipped;
				const had_there = points_of(flipped, (time) => [time, engine.solution.slice()]);
				while (had_there.length < 2000) flipped.on(flips.settings.rate / 60);
				const own = [];
				for (let count = 0; count < 40; count++) {
					const [time, solution] = pick(had_there, random);
					flipped.look_at({ time: time });
					own.push([time + " s", apart(flipped.message.now, time) || apart(engine.solution, solution, [], "the solution")]);
				}
				checks.push(all("With logic, at the run's own time points: what was there", own));

				const { apart: pauses } = past_class;
				past_class.apart = { on: 0, again: pauses.again };
				try {
					smooth.look_at({ time: Infinity });
					const { now, past: { acts } } = smooth.message;
					smooth.send(change_of(smooth, random));
					smooth.on(analog.settings.rate / 60);
					smooth.look_at({ time: now });
					checks.push(same("At the time of a change: time and changes so far", smooth.message.now + ", " + smooth.message.past.acts, now + ", " + acts));
				}
				finally {
					past_class.apart = pauses;
				}
				return checks;
			}
		},
		{
			id: "past_wrong_count",
			group: "Going back in time",
			title: "The example with a wrong count, looked back into and put right",
			about: "The example Going back in time: a wrong count runs for 24 clocks. Looked back at from there, its second counter is one ahead from clock 8 on, and one more with each round. On the way there the first counter is at 6 and at 4, each for as long as the text says, and the gate gives a pulse as long; in the middle of it that is what shows. From clock 7 on, with the input at 1, the second counter is right.",
			run: () => {
				const checks = [];
				const { document, words } = example("going_back");
				const run = begin(document);
				const [, count, six, laps] = document.probes;
				const nets_of_probe = (probe) => {
					const nets = [];
					for (const { net } of circuit.probe_terms(run.compiled, probe).bits) nets.push(net);
					return nets;
				};
				// The number that a probe reads in the last snapshot.
				const read = (probe) => {
					let number = 0;
					for (const [bit, net] of nets_of_probe(probe).entries()) number += (logic.read(run.message.logic.nets[net]) === logic.high) * 2 ** bit;
					return number;
				};
				const told = new Map([[count, []], [six, []]]);
				while (run.message.clock.count < 24 || run.message.now < 12.1) {
					run.on(0.3);
					const { times, probes } = run.message.changes;
					for (const [at, time] of times.entries())
						for (const [probe, list] of told)
							if (document.probes[probes[at]] === probe) list.push(time);
				}
				const counts = (from) => {
					const rows = [];
					for (let clock = from; clock <= 24; clock++) {
						run.look_at({ clock: clock });
						rows.push(read(count) + ':' + read(laps));
					}
					return rows.join(' ');
				};
				checks.push(same("Counts and laps, clock by clock", counts(0), "0:0 1:0 2:0 3:0 4:0 5:0 6:0 7:1 0:2 1:2 2:2 3:2 4:2 5:2 6:2 7:3 0:4 1:4 2:4 3:4 4:4 5:4 6:4 7:5 0:6"));
				checks.push(says("In its words", words, "after one round LAPS is at 2"), says("And", words, "at clock 7 LAPS is still at 1"));
				run.look_at({ clock: 8 });
				const { last } = run.message.clock;
				const spans = (list) => {
					const near = [];
					for (const time of list)
						if (time >= last && time < last + 1e-6) near.push(time);
					const found = [];
					for (let at = 1; at < near.length; at++) found.push(((near[at] - near[at - 1]) * 1e9).toFixed(1));
					return { from: near[0], text: found.join(", ") };
				};
				const [way, pulse] = [spans(told.get(count)), spans(told.get(six))];
				checks.push(same("Between its changes at clock 8, in ns", way.text, "18.4, 18.4"), same("The gate's pulse there, in ns", pulse.text, "18.4"), says("In its words", words, "at 6 and at 4 for 18.4 ns each"));
				const shown = [];
				for (const time of [way.from - 1e-9, way.from + 9.2e-9, way.from + 27.6e-9, way.from + 46e-9, pulse.from + 9.2e-9]) {
					run.look_at({ time: time });
					shown.push(read(count) + ':' + read(six) + ':' + read(laps));
				}
				checks.push(same("Count, gate and laps on the way, and in the middle of the pulse", shown.join(' '), "7:0:1 6:0:1 4:1:1 0:0:1 4:1:1"));
				run.look_at({ clock: 7 });
				part_of(document, "IN1").values.on = true;
				run.send({ type: "values", changes: engine_class.changes(run.compiled.netlist, circuit.compile(document).netlist), view: run.message.past.view });
				run.on(12.1 - run.message.now);
				checks.push(same("From clock 7 on, with IN1 at 1", counts(7), "7:1 0:1 1:1 2:1 3:1 4:1 5:1 6:1 7:2 0:2 1:2 2:2 3:2 4:2 5:2 6:2 7:3 0:3"), says("In its words", words, "tap IN1"));
				return checks;
			}
		},
		{
			id: "past_stops",
			group: "Going back in time",
			title: "Back to the instruction, the step and the breakpoint before",
			about: "The reference computer works on Fibonacci's numbers at 100 kHz. One run stops at each instruction, at each step of the microcode or wherever a breakpoint has it stop. Another one goes by all of these, and only from its end somebody looks back: to the last one before that, and to the one before what shows, and so on to the start, where there is none, and what shows stays. They are the same places, each with the same time, clock and nets, from the run's last time point before it on; so a breakpoint that is set afterwards still finds what it would have stopped at. The breakpoints are looked at at the clock's edges or at any moment, on nets, on a word of the memory, and on the voltage of a capacitor that a pulse charges again and again, which comes to 1 between two edges of the clock. What is so at each edge and not between two became so at the first one, from whatever moment the search sets out. And from an earlier clock on, the next step or instruction is where it is for a run that came no farther than that clock; gone by in a step of one clock, which does not stop at its own edge, it is found again on the way back.",
			run: () => {
				const checks = [];
				const froms = [];
				const { apart: pauses } = past_class;
				const charged = () => joined([
					["pulse_voltage", { low: 0, high: 5, delay: 0, rise: 1e-9, fall: 1e-9, width: 3e-6, period: 7e-6 }, ["source", "ground"]], ["resistor", { resistance: 1e3 }, ["source", "charged"]], ["capacitor", { capacitance: 1e-9 }, ["charged", "ground"]],
					["logic_not", {}, ["charged", "low"]], ["logic_clock", { frequency: 1e5 }, ["CLK"]], ["dc_voltage", { voltage: 5 }, ["VCC", "ground"]]
				]);
				const computer = () => cleared(computers.blocks("fibonacci"), 1e5);
				const always = (text) => ({ text: text, always: true });
				// Where the solver's last time point is, to the picosecond: it may stand some femtoseconds after the logic's.
				const place_of = ({ message, stops }) => ({ now: Math.round(message.now / 1e-12), count: message.clock.count, nets: nets_of(message), stop: stops[stops.length - 1] });
				// The computer's reset ends after two clocks.
				const started = (document, how) => {
					const run = begin(document, how);
					const clear = part_of(document, "CLEAR");
					if (!clear) return run;
					run.on(2.2e-5);
					clear.values.on = true;
					run.send({ type: "values", changes: engine_class.changes(run.compiled.netlist, circuit.compile(document).netlist) });
					return run;
				};
				// Now and then the computer does something else for a moment, wherever the run is.
				const random = random_from(1);
				let ticks = 0;
				performance.now = () => ticks += random() < 0.2 ? 10 : 0.01;
				try {
					for (const [words, goal, points, build, seconds] of [
						["Instructions", "instruction", [], computer, 6e-4], ["Microsteps", "microstep", [], computer, 2e-4], ["PC == 4", null, ["PC == 4"], computer, 1.2e-3], ["CARRY changes or A > 1", null, ["CARRY changes", "A > 1"], computer, 1.2e-3], ["A word is written, seen at an edge", null, ["MEMORY is written"], computer, 1.2e-3],
						["A word is written, at any moment", null, [always("MEMORY[13] is written"), always("MEMORY[14] == 1")], computer, 1.2e-3], ["A voltage reads 1, at any moment", null, [always("charged")], charged, 1e-4], ["A voltage reads 1, at an edge", null, ["charged"], charged, 1e-4], ["What is so at each edge, and not between two", null, ["CLK == 0"], charged, 1e-4]
					]) {
						// With a moment at nearly every time point, also where a search goes over them again.
						if (build === charged) past_class.apart = { on: 0, again: 0.1 };
						const breakpoints = [];
						for (const point of points) breakpoints.push(typeof point === "string" ? { text: point } : point);
						const settings = { breakpoints: breakpoints, watch: [] };
						const forward = started(build(), { past: false, settings: settings, step: 5e-6 });
						const begun = forward.message.now;
						const places = [];
						while (forward.message.now < seconds) {
							const before = forward.stops.length;
							forward.send({ type: "advance", until: seconds, budget: Infinity, goal: goal ? { id: goal, begins: true } : null });
							if (forward.stops.length > before) places.push(place_of(forward));
						}
						const back = started(build(), { step: 5e-6 });
						const had = points_of(back);
						while (back.message.now < seconds) back.on(Math.min(build === charged ? 7e-6 : 3e-5, seconds - back.message.now));
						const { plan } = debugger_class.plan(back.look, settings);
						back.send({ type: "debug", plan: Object.assign({ id: 2 }, plan) });
						const rows = [];
						for (let at = places.length - 1; at >= 0; at--) {
							back.look_at({ goal: goal || "breakpoint" }, at % 2 ? Infinity : 1);
							const { now, past: { missed, view } } = back.message;
							rows.push(["the one numbered " + (at + 1), missed ? "none was found" : apart(place_of(back), places[at], [], "there")]);
							let last = 0;
							for (const time of had)
								if (time < now - 0.5e-12) last = time;
							if (last) froms.push([words + ", the one numbered " + (at + 1), apart(view.at, last, [], "from")]);
						}
						// An instruction began while the computer was held in its reset, before the other run had its first goal.
						let { now } = back.message;
						back.look_at({ goal: goal || "breakpoint" }, 1);
						if (goal && !back.message.past.missed && back.message.now < begun) {
							({ now } = back.message);
							back.look_at({ goal: goal }, 1);
						}
						checks.push(all(words, rows), same(words + ": none before the first, and what shows stays", back.message.past.missed && back.message.now === now, true));
					}
				}
				finally {
					past_class.apart = pauses;
					delete performance.now;
				}
				checks.push(all("The time points from which on it stops there: the last ones before that", froms));

				const settings = { breakpoints: [], watch: [] };
				for (const goal of ["microstep", "instruction"]) {
					const [back, forward] = [started(computer(), { settings: settings, step: 5e-6 }), started(computer(), { past: false, settings: settings, step: 5e-6 })];
					back.on(6e-4);
					const [rows, stepped] = [[], []];
					for (const count of [6, 9, 14, 23, 32, 41]) {
						forward.send({ type: "advance", until: Infinity, budget: Infinity, clocks: count, pass: count });
						back.look_at({ clock: count });
						for (const run of [forward, back]) run.send({ type: "advance", until: Infinity, budget: Infinity, goal: { id: goal, begins: true } });
						const next = place_of(forward);
						rows.push(["from clock " + count, apart(place_of(back), next, [], "there")]);
						// A step of one clock does not stop at its own edge, whatever begins there.
						back.look_at({ clock: next.count });
						back.send({ type: "advance", until: Infinity, budget: Infinity, clocks: next.count + 1, pass: next.count + 1 });
						back.look_at({ goal: goal });
						stepped.push(["at the edge after clock " + next.count, apart(place_of(back), next, [], "there")]);
					}
					checks.push(all("From an earlier clock on to the next " + goal, rows), all("Gone by in a step of one clock, and back to that " + goal, stepped));
				}
				return checks;
			}
		},
		{
			id: "past_failure",
			group: "Going back in time",
			title: "A run that stopped with an error",
			about: "A switch puts a second voltage source on the first, and the run stops there: these equations have no solution. Its past is there all the same: before the switch the capacitor's voltage is as a resistor of 1 kΩ charges 100 nF. Along the run again it stops at the same time with the same words. From a moment before it, with the switch left alone and another resistor, it goes on, and there is no error any more; and where the switch closes again there is one again.",
			run: () => {
				const checks = [];
				const netlist = { node_count: 3, temperature: 300.15, elements: [
					{ id: "V1", kind: "source", type: "voltage", nodes: [1, 0], waveform: { shape: "pulse", v1: 0, v2: 5, delay: 1e-4, rise: 1e-9, fall: 1e-9, width: 1, period: 2 } },
					{ id: "R1", kind: "resistor", nodes: [1, 2], resistance: 1000 },
					{ id: "C1", kind: "capacitor", nodes: [2, 0], capacitance: 1e-7 },
					{ id: "S1", kind: "switch", nodes: [1, 0], closed: false }
				] };
				const simulation = new simulation_class();
				let message = null;
				const send = (command) => {
					const answer = simulation.handle(structuredClone(Object.assign({ generation: 1, budget: Infinity }, command)));
					if (answer) message = structuredClone(answer.message, { transfer: answer.transfer });
				};
				const words = () => message.failure ? "stopped at " + message.failure.time + ": " + message.failure.message : "goes on at " + message.now + " s";
				const volts = (label, resistance, volts_then = 0, since = 1e-4) => {
					const wanted = 5 + (volts_then - 5) * Math.exp(-(message.now - since) / (resistance * 1e-7));
					return { label: label, value: Math.abs(message.voltages[2] - wanted), limit: 5e-3, unit: "volt", passed: Math.abs(message.voltages[2] - wanted) <= 5e-3 };
				};
				send({ type: "load", netlist: netlist, options: {}, max_step: 2e-6, probes: [], limits: [], past: true });
				send({ type: "advance", until: 2e-4 });
				send({ type: "switch", id: "S1", closed: true });
				send({ type: "advance", until: 1e-3 });
				const failed = words();
				checks.push(check("With the switch closed", failed.startsWith("stopped at 0.0002"), failed, "stopped at 0.0002…"));
				send({ type: "look", place: { time: 1.8e-4 } });
				checks.push(same("Before that", words().startsWith("goes on at 0.00018"), true), volts("The capacitor there, off by", 1000));
				send({ type: "advance", until: 1 });
				checks.push(same("Along to the end", words(), failed), same("Which is the present", message.past.view, null));
				send({ type: "advance", until: 1 });
				checks.push(same("And no farther", words(), failed));
				send({ type: "look", place: { time: 1.5e-4 } });
				const [then, there] = [message.now, message.voltages[2]];
				send({ type: "values", changes: [{ id: "R1", values: { resistance: 2000 } }], view: message.past.view });
				send({ type: "advance", until: 4e-4 });
				checks.push(check("From a moment before it, with 2 kΩ", !message.failure && message.now >= 4e-4 && message.past.acts === 1, words() + ", changes " + message.past.acts, "goes on, changes 1"), volts("The capacitor then, off by", 2000, there, then));
				send({ type: "switch", id: "S1", closed: true });
				send({ type: "advance", until: 1e-3 });
				checks.push(check("With the switch closed again", Boolean(message.failure) && message.failure.time > 4e-4, words(), "stopped after 0.0004"));
				send({ type: "look", place: { time: 3e-4 } });
				checks.push(volts("And looked back into again, off by", 2000, there, then));
				return checks;
			}
		},
		{
			id: "past_trace",
			group: "Going back in time",
			title: "The debugger's trace after a change in the past",
			about: "The reference computer works on Fibonacci's numbers for 560 clocks, and the trace is let keep so few of them that some instructions are only in its totals any more. Then a word of the memory is written by hand at the end of clock 546, which lies in the middle of an instruction, while the simulation is on its way to clock 520 already. The trace is cut there: it is that of a run which never came farther, with the same clocks, instructions, words written, drivers of the bus and totals; and it stays the same as that run's as both go on from there. Cut at a place that it does not go back to any more, it begins anew.",
			run: () => {
				const checks = [];
				const { limit } = trace_class;
				trace_class.limit = 40;
				try {
					const build = () => cleared(computers.blocks("fibonacci"), 1e5);
					const [document, other] = [build(), build()];
					const [run, third] = [begin(document, { step: 5e-6 }), begin(other, { past: false, step: 5e-6 })];
					for (const [one, drawn] of [[run, document], [third, other]]) {
						one.on(2.2e-5);
						part_of(drawn, "CLEAR").values.on = true;
						one.send({ type: "values", changes: engine_class.changes(one.compiled.netlist, circuit.compile(drawn).netlist) });
					}
					while (run.message.clock.count < 560) run.on(2e-4);
					checks.push(check("Clocks that the trace has, and instructions over so far", run.trace.length < 560 && run.trace.finished > 100, run.trace.length + ", " + run.trace.finished, "fewer than 560, more than 100"));
					run.look_at({ clock: 546 });
					const { view } = run.message.past;
					while (third.message.now < view.at) third.on(Math.min(2e-4, view.at - third.message.now));
					third.cut(view.deed.time);
					// The last clocks and instructions: how many older ones a trace still has goes with how many it is given at once. first and last are places in what it has.
					const latest = (one) => {
						const { rows, instructions, finished, kinds, drivers, words } = noted(one);
						return { rows: rows.slice(-30), instructions: instructions.slice(-5), finished: finished, kinds: kinds, drivers: drivers, words: words };
					};
					const apart_there = () => apart(latest(run), latest(third), ["first", "last"]);
					run.trace.cut(run.message.clock.last);
					checks.push(same("Cut there", apart_there() || "as the run that never came farther", "as the run that never came farther"));
					const { step } = run.look;
					checks.push(check("In the middle of an instruction", circuit.bit_values(step.bits, run.message).join('') !== '0'.repeat(step.width), circuit.bit_values(step.bits, run.message).join(''), "no step 0"));
					const words = memories.blank({ words: 14, start: null });
					[words.values[13], words.known[13]] = [100, 1];
					const change = { type: "values", changes: memories.pokes(run.memory.lanes, words, [13]) };
					const { message } = run;
					run.send({ type: "look", place: { clock: 520 }, budget: 0.05 });
					run.send(Object.assign({ view: view }, change));
					run.message = message;
					third.send(change);
					const rows = [];
					for (let count = 0; count < 4; count++) {
						run.on(1.7e-4);
						third.on(1.7e-4);
						rows.push(["after " + run.message.clock.count + " clocks", apart(run.message, third.message, beside.concat("evaluations", "sample_times", "sample_values", "changes")) || apart_there()]);
					}
					checks.push(all("And as both go on", rows));
					run.look_at({ clock: 100 });
					run.trace.cut(run.message.clock.last);
					checks.push(same("Cut where it does not go back to: clocks, instructions over and kinds of them", [run.trace.length, run.trace.finished, run.trace.kinds.size].join(), "0,0,0"));
				}
				finally {
					trace_class.limit = limit;
				}
				return checks;
			}
		},
		{
			id: "past_values",
			group: "Going back in time",
			title: "The parts have the values that they had",
			about: "A switch and a resistor on the sheet, and two blocks that share one definition at first. A run goes through six changes: the switch, the resistor, the resistor in one block, the switch in the other, a value of a block's own for what is in it, and the switch again. The circuit is kept after each. Then it goes back and forth among them, in any order, and is the same circuit for the simulation as it was then; a part that somebody moved on the board since stays where it is. What is saved meanwhile is the circuit after all changes. A change that no run goes by, as the text at a net that nothing reads, is no moment of the run and stays at each of them. A change made while an earlier one shows takes the place of all that came after it. And an edit in one of the two blocks that was undone, after which they share their definition again, changes only that one between the two.",
			run: () => {
				const checks = [];
				const build = () => {
					const drawn = joined([["dc_voltage", { voltage: 5 }, ['a', "ground"]], ["toggle", { closed: false }, ['a', 'b']], ["resistor", { resistance: 1000 }, ['b', "ground"]], ["resistor", { resistance: 50 }, [null, null]]]);
					const type = define(drawn, "B1", "HALF", [["IN", "both"], ["OUT", "both"]], [["resistor", ["IN", "MID"], { resistance: 100 }], ["toggle", ["MID", "OUT"], { closed: true }]]);
					for (const [column, name] of ["X1", "X2"].entries()) {
						const instance = parts.create(type, 40 * column, 40, drawn.parts);
						instance.id = name;
						drawn.parts.push(instance);
						for (const [index, [x, y]] of parts.terminals(instance).entries()) drawn.parts.push(Object.assign(parts.create(index ? "ground" : "net_label", x, y, drawn.parts), index ? {} : { name: 'b' }));
					}
					return drawn;
				};
				const project = build();
				const at = (id, given = project) => blocks.locate(given, id).part;
				const netlist = (given = project) => {
					blocks.bind(given.blocks);
					return circuit.compile(given).netlist;
				};
				const rewind = new rewind_class(project);
				const [toggle, resistor, loose] = ["S1", "R1", "R2"];
				const had = [netlist()];
				const change = (edit, work) => {
					work();
					blocks.bind(project.blocks);
					rewind.note(edit);
					had.push(netlist());
				};
				change(false, () => at(toggle).values.closed = true);
				change(true, () => at(resistor).values.resistance = 2200);
				change(true, () => {
					blocks.own(project, "X1");
					at("X1.R1").values.resistance = 330;
				});
				change(false, () => {
					blocks.own(project, "X2");
					at("X2.S1").values.closed = false;
				});
				change(true, () => blocks.override(at("X1"), "R1.resistance", 470));
				change(false, () => at(toggle).values.closed = false);
				let different = 0;
				for (let place = 1; place < had.length; place++)
					if (apart(had[place], had[place - 1])) different++;
				checks.push(same("Changes that the simulation goes by", different, 6));
				const { x } = at(loose);
				at(loose).x += 3;
				const rows = [];
				const saved = [];
				for (const place of [3, 0, 6, 2, 5, 1, 4, 0, 2]) {
					const changed = rewind.go(place);
					blocks.bind(project.blocks);
					rows.push(["after " + place + " changes", changed ? apart(netlist(), had[place]) : "nothing changed"]);
					saved.push(["from the one after " + place, apart(netlist(rewind.whole(JSON.parse(JSON.stringify(project)))), had[6])]);
					blocks.bind(project.blocks);
				}
				checks.push(all("Places that have the circuit as it was", rows), all("What is saved from there is the last one", saved), same("A part that was moved stays there", at(loose).x, x + 3), same("Once more to the same place", rewind.go(2), false));
				checks.push(same("An edit would be lost by a change here", rewind.edited, true));
				rewind.go(5);
				checks.push(same("And here, where only a switch comes after", rewind.edited, false));

				// A value that the simulation is not told of.
				rewind.go(2);
				at(resistor).values.tolerance = 1;
				rewind.settle();
				const tolerances = [];
				for (const place of [0, 6, 2]) {
					rewind.go(place);
					tolerances.push(at(resistor).values.tolerance);
				}
				checks.push(same("What no run goes by, at three places", tolerances.join(), "1,1,1"));

				at(toggle).values.closed = false;
				rewind.note(false);
				const now = netlist();
				rewind.go(0);
				rewind.go(Infinity);
				blocks.bind(project.blocks);
				checks.push(same("After another change at the second place, the last is that one", apart(netlist(), now) || "it is", "it is"), same("And the resistor in the first block is as it was", at("X1.R1").values.resistance, 100));

				// As undo does it: the two blocks share one definition again.
				const other = build();
				const again = new rewind_class(other);
				const { parts: first, blocks: definitions } = JSON.parse(JSON.stringify(other));
				blocks.own(other, "X1");
				at("X1.R1", other).values.resistance = 330;
				blocks.bind(other.blocks);
				again.note(true);
				Object.assign(other, { parts: first, blocks: definitions });
				blocks.bind(other.blocks);
				again.note(true);
				again.go(1);
				checks.push(same("Between an edit in one block and its undo: the resistor there, and in the other", at("X1.R1", other).values.resistance + ", " + at("X2.R1", other).values.resistance, "330, 100"));
				return checks;
			}
		},
		{
			id: "past_watchers",
			group: "Going back in time",
			title: "What is asked for while an earlier moment shows",
			about: "The reference computer has run for some 40 clocks. A bit of its memory's text is written by hand, to act at the end of the next stretch, and at once somebody looks back: it acts where the run stands. While an earlier clock shows, a probe is put on a net, other breakpoints are set, which ask for each word that is written, one at the clock's edges and one at any moment, and the memory is no more watched and then watched again. Back at the end all of that holds, as in a run that nobody looked back into and that was given the same there: the same points of the probe, the same stops. Later it goes along its last 40 clocks once more: the breakpoints stop it where they did, and past the end they still find each word. And the snapshot of an earlier moment tells nothing of what was told before: no points, no changes, no clocks of the trace.",
			run: () => {
				const checks = [];
				const documents = [cleared(computers.blocks("fibonacci"), 1e5), cleared(computers.blocks("fibonacci"), 1e5)];
				const [run, twin] = [begin(documents[0], { step: 5e-6 }), begin(documents[1], { past: false, step: 5e-6 })];
				for (const [index, one] of [run, twin].entries()) {
					one.on(2.2e-5);
					part_of(documents[index], "CLEAR").values.on = true;
					one.send({ type: "values", changes: engine_class.changes(one.compiled.netlist, circuit.compile(documents[index]).netlist) });
					one.on(4e-4);
				}
				const words = memories.blank({ words: 14, start: null });
				[words.values[13], words.known[13]] = [100, 1];
				const change = { type: "values", changes: memories.pokes(run.memory.lanes, words, [13]) };
				run.send(Object.assign({ waits: true }, change));
				twin.send(change);
				run.look_at({ clock: 20 });
				const { sample_times, changes, passed, debug, memory } = run.message;
				checks.push(same("Told of an earlier moment: points, changes, ratings, rows of the trace", [sample_times.length, changes.times.length, passed.length, debug.rows.length].join(), "0,0,0,0"), same("And all words of the memory", memory[0].whole && memory[0].values.length, run.memory.words));
				let net = null;
				for (const { signal } of run.columns)
					if (signal.width === 8 && net === null) net = signal.bits;
				const asked = [
					{ type: "probes", probes: [{ id: "P1", bits: net }] }, { type: "debug", plan: Object.assign({ id: 2 }, debugger_class.plan(run.look, { breakpoints: [{ text: "MEMORY is written" }, { text: "MEMORY is written", always: true }], watch: [] }).plan) },
					{ type: "memory", lanes: null }, { type: "memory", lanes: run.memory.lanes }
				];
				for (const command of asked) run.send(command);
				run.look_at({ clock: 12 });
				checks.push(same("The clock that shows", run.message.clock.count, 12));
				run.look_at({ time: Infinity });
				for (const command of asked) twin.send(command);
				twin.on(0);
				[run.stops, twin.stops] = [[], []];
				const beside_it = () => apart(run.message, twin.message, beside.concat("evaluations")) || apart(run.stops, twin.stops, [], "the stops") || apart([run.live.values, run.live.unknowns], [twin.live.values, twin.live.unknowns], [], "the memory");
				const rows = [["there", beside_it()]];
				let points = 0;
				for (let count = 0; count < 12; count++) {
					run.on(3e-4);
					twin.on(3e-4);
					points += run.message.sample_times.length;
					rows.push(["after " + run.message.clock.count + " clocks", beside_it()]);
				}
				checks.push(all("Back at the end, as the run that was asked there", rows), check("Stops at the new breakpoints", run.stops.length > 8 && run.stops[0].id !== run.stops[1].id, run.stops.length, "> 8"), check("Points of the new probe", points > 100 && run.message.probe_ids.join() === "P1", points, "> 100"));

				// The run stands at the clock's edge after a word was written, and the second time right where one was, which the next edge still has to ask for.
				let had = run.stops;
				const [again, further] = [[], []];
				for (let pass = 0; pass < 2; pass++) {
					run.stops = [];
					run.look_at({ clock: run.message.clock.count - 40 });
					while (run.message.past.view) run.on(3e-4);
					again.push(["to " + run.message.now + " s", run.stops.length > 1 ? apart(run.stops, had.slice(-run.stops.length), [], "the stops") : "stops only " + run.stops.length + " times"]);
					[run.stops, twin.stops] = [[], []];
					for (let count = 0; count < 5; count++) {
						run.on(3e-4);
						twin.on(3e-4);
						further.push(["after " + run.message.clock.count + " clocks", beside_it()]);
					}
					had = had.concat(run.stops);
				}
				checks.push(all("Once more along the last 40 clocks: the same stops", again), all("And past its end, as the other run", further), check("Stops there", run.stops.length > 4, run.stops.length, "> 4"));
				return checks;
			}
		},
		{
			id: "past_page",
			group: "Going back in time",
			title: "What is told of a moment",
			about: "What the page keeps while a circuit runs, without its elements. Three LEDs get too much current, one from the start, one a millisecond later and one after five: at an earlier moment only those are damaged that were so by then; where the run goes on from there in another way, the third one is as new; and a new run knows of no moment of the one before. Two outputs against each other tell when that began: then their net is X, and 10 ps before it is not. (Where a second takes a second to run, what lies within 4 ps is one moment for the solver.) The logic analyzer's changes after a moment go. And of a memory that shows another moment, the words that are others than before are marked, and none as it is opened there.",
			run: () => {
				const checks = [];
				const [drawn, sources] = [[], [["dc_voltage", { voltage: 5 }]]];
				for (const delay of [1e-3, 5e-3]) sources.push(["pulse_voltage", { low: 0, high: 5, delay: delay, rise: 1e-6, fall: 1e-6, width: 1, period: 2 }]);
				for (const [index, [type, values]] of sources.entries()) drawn.push([type, values, ['a' + index, "ground"]], ["resistor", { resistance: 33 }, ['a' + index, 'b' + index]], ["led_red", {}, ['b' + index, "ground"]]);
				const document = joined(drawn);
				document.settings.rate = 1e-2;
				const run = begin(document);
				damage.clear();
				damage.take(run.compiled, run.message.passed, true);
				while (run.message.now < 1e-2) {
					run.on(1e-3);
					damage.take(run.compiled, run.message.passed, true);
				}
				const now = () => damage.ids().join(' ') || "none";
				checks.push(same("All three", now(), "D1 D2 D3"));
				const [early, late] = [damage.since("D2"), damage.since("D3")];
				checks.push(check("When, for the two that were not so from the start", early > 2e-3 && early < 2.2e-3 && late > 6e-3 && late < 6.2e-3 && damage.since("D1") === null, [damage.since("D1"), early, late].join(", "), "null, 2 to 2.2 ms, 6 to 6.2 ms"), says("In its text", damage.text("D3"), "That was at t = 6.0"));
				const shown = [];
				for (const time of [0, early, late, Infinity]) shown.push(damage.show(time) + ' ' + now());
				checks.push(same("At 0, at each of the two moments, and now, and whether that is something else", shown.join(", "), "true D1, true D1 D2, true D1 D2 D3, false D1 D2 D3"));
				damage.show(3e-3);
				checks.push(same("Of one that was as new then", damage.has("D3") + ", " + damage.text("D3"), "false, null"));
				damage.cut(3e-3);
				damage.show(Infinity);
				checks.push(same("Where the run goes on otherwise from 3 ms", now(), "D1 D2"));
				damage.reload();
				checks.push(same("In a new run it is so from the start", now() + ", " + damage.since("D2") + ", " + damage.show(0), "D1 D2, null, false"));
				damage.clear();

				const bus = example("contention").document;
				const fight = begin(bus);
				fight.on(0.3);
				part_of(bus, "IN4").values.on = true;
				fight.send({ type: "values", changes: engine_class.changes(fight.compiled.netlist, circuit.compile(bus).netlist), waits: true });
				let since = null;
				for (let count = 0; count < 10; count++) {
					fight.on(1 / 60);
					for (const told_of of contention.told(fight.compiled, fight.message.logic.conflicts, fight.message))
						if (told_of.elements.join() === "U1,U2") since = told_of.since;
				}
				const { bits } = circuit.probe_terms(fight.compiled, bus.probes[2]);
				const letters = [];
				for (const time of [since - 1e-11, since]) {
					fight.look_at({ time: time });
					letters.push(logic.values[circuit.bit_values(bits, fight.message)[0]]);
				}
				checks.push(check("Two outputs against each other: since when", since > 0.3 && since < 0.35, since, "0.3 to 0.35 s"), same("Their net 10 ps before, and then", letters.join(", "), "1, X"));

				const signal = signals.make("P1", 1);
				for (const [time, letter] of [[1, '0'], [2, '1'], [3, '0']]) signals.set(signal, time, 0, letter);
				const kept = [];
				for (const time of [3, 2.5, 2, 0.5]) {
					signals.cut(signal, time);
					kept.push(signal.times.join('+') + ' ' + signal.values.join(''));
				}
				checks.push(same("Changes that stay after 3, 2.5, 2 and 0.5 s", kept.join(", "), "1+2+3 010, 1+2 01, 1+2 01,  "));

				const live = new live_class([{ id: "U1", name: 'M', width: 4 }], 4);
				const lane = (values, written = []) => [{ whole: true, values: Uint32Array.from(values), unknowns: new Uint32Array(4), written: Uint32Array.from(written), read: new Uint32Array(0), reading: new Uint32Array(0) }];
				const marks = [];
				for (const [values, moved] of [[[1, 2, 3, 4], false], [[1, 5, 3, 0], true], [[1, 5, 3, 0], true], [[9, 9, 9, 9], false]]) marks.push(Array.from(live.take(lane(values), moved).written).join('+') || "none");
				checks.push(same("Words marked: opened there, at another moment, once more there, back at the end", marks.join(", "), "none, 1+3, none, none"));
				return checks;
			}
		},
		{
			id: "past_dots",
			group: "Going back in time",
			title: "The dots of the currents",
			about: "The eye takes each dot to have gone to the nearest place, so it is held against that in every picture, for currents from a hundredth to 10,000 times the one of a grid square a second, at 10 to 120 pictures a second: they go the way of the current, as far as it says and never farther than a fifth of a grid square. Then the circuit stands still and other moments of it show: the dots go the way that time went, as fast as the hand goes, whether many moments show on its way or few, turn round at once with it, and stand still soon after the last one. And where a picture takes long, there is none for them alone while a moment is looked for: with what was found they go all the way since.",
			run: () => {
				const checks = [];
				const [quick, slow] = [1 / 60, 0.04];
				let [wrong, off, most] = [0, 0, 0];
				for (const elapsed of [1 / 120, quick, slow, 0.1])
					for (const size of [0.01, 0.3, 1, 7, 30, 48, 60, 90, 1e4])
						for (const current of [size, -size]) {
							let place = 0;
							for (let picture = 0; picture < 100; picture++) {
								const next = dots.moved(place, current * elapsed);
								const seen = next - place - Math.round(next - place);
								if (Math.sign(seen) !== Math.sign(current)) wrong++;
								off = Math.max(off, Math.abs(Math.abs(seen) - Math.min(0.2, size * elapsed)));
								most = Math.max(most, Math.abs(next));
								place = next;
							}
						}
				checks.push(same("Pictures in which they seem to go the wrong way, of 7,200", wrong, 0), check("How far they go is off by at most", off < 1e-12, off, 1e-12), check("Where they are, as a part of a grid square", most < 1, most, "below 1"));

				// So many frames of a drag, over so much of the run in a second (hand), below 0 for back, with another moment before every one of them, or every so many (each): how fast they go in each, against the run.
				const drag = (hand, frames, each = 1) => {
					const speeds = [];
					for (let frame = 0; frame < frames; frame++) {
						if (frame % each === 0) dots.follow(hand * each * quick);
						speeds.push(dots.next(quick, false, false) / quick);
					}
					return speeds;
				};
				// The same as a mean, once they go as fast as they do by it.
				const mean = (hand, each) => {
					let sum = 0;
					for (const speed of drag(hand, 120, each).slice(60)) sum += speed;
					return sum / 60;
				};
				// Until they stand still: for how many seconds, and how far they go in that time, in seconds of the run.
				const rest = () => {
					let [seconds, far] = [0, 0];
					for (let step = dots.next(quick, false, false); step && seconds < 10; step = dots.next(quick, false, false)) {
						seconds += quick;
						far += step;
					}
					return { seconds: seconds, far: far };
				};
				const within = (label, value, least, most) => check(label, value >= least && value <= most, value, least + " to " + most);
				checks.push(same("As it runs, by the time of yours, in long frames too", dots.next(slow, true, true), slow), same("As it stands still, and nothing else shows", dots.next(quick, false, false), 0));
				dots.follow(-0.001);
				const one = rest();
				checks.push(within("One moment back, a thousandth of the run: how far", one.far, -0.15, -0.14), within("And for how long", one.seconds, 0.4, 0.5));
				checks.push(within("Back over a twentieth of the run in a second", mean(-0.05, 1), -1, -0.9));
				checks.push(within("Over a quarter of it, with 60 moments on the way", mean(-0.25, 1), -1.65, -1.35), within("The same with 10", mean(-0.25, 6), -1.65, -1.35));
				checks.push(within("Over all of it: the fastest", Math.min(...drag(-1, 60)), -3, -2.8));
				dots.follow(0.001);
				checks.push(within("Then one moment forward: at once forward", dots.next(quick, false, false) / quick, 0.9, 1));
				drag(-1, 60);
				checks.push(within("After the last one: for how long", rest().seconds, 0.5, 0.7));
				dots.follow(0);
				checks.push(same("The same moment once more", dots.next(quick, false, false), 0));
				dots.follow(0 / 0);
				checks.push(same("The only one of a run that has not begun", dots.next(quick, false, false), 0));
				drag(-1, 60);
				dots.follow(0);
				checks.push(within("The same on the way: they go on", dots.next(quick, false, false) / quick, -3, -2));
				checks.push(same("As it runs again", dots.next(quick, true, false), quick), same("And as it pauses after that", dots.next(quick, false, false), 0));

				// A moment is looked for, and nothing else is to be drawn; then one is found.
				drag(-1, 60);
				checks.push(check("Where pictures are quick they go on meanwhile", dots.next(quick, false, true) < 0, "on", "on"));
				const go = (waits) => {
					rest();
					drag(-1, 60);
					const steps = [];
					for (const elapsed of [slow, quick, quick, quick]) steps.push(dots.next(elapsed, false, waits));
					steps.push(dots.next(quick, false, false));
					return steps;
				};
				let far = 0;
				for (const step of go(false)) far += step;
				const waited = go(true);
				checks.push(same("Where the last one took 40 ms they wait", waited.slice(0, 4).join(", "), "0, 0, 0, 0"), check("With what was found they go all the way since: off by", Math.abs(waited[4] - far) < 1e-12, waited[4] - far, 1e-12));
				rest();
				return checks;
			}
		},
	];
}

module.exports = { tests: tests };
