/*
	circuit_simulator: tests of motors on the board (roadmap steps 4.9 to 4.11), run by run.js in Node. Validation.js has the motors'
	equations and their drivers' numbers against their exact solutions and their datasheets; these are of what the page makes of them,
	each circuit compiled (Circuit.compile), checked (Topology.check) and run by Simulation with its ratings watched, as the page runs it.

	- What a motor's panel shows: its speed, its torque and where its power goes, against the closed form of its steady state, for a brake and
	  a weight either way, turning, held still and turned back; while it speeds up and coasts the parts of its power add up to it.
	- Its ratings: a start does no harm, nor a load its datasheet allows for good; one that holds it still does, after the time in which its
	  datasheet's thermal resistances and time constants, here as two thermal RC networks solved step by step, heat its winding to its limit.
	- Probes for its speed, torque and angle, in a file and on a breadboard, and a sweep of its load.
	- Its shaft on the screen (Shafts.js): never a turn that is not there.
	- What a stepper's panel shows: where it rests in every full and half step, what its two windings take, what a brake and a weight do
	  to it, the steps it loses, and when a voltage on them is more than it stands.
	- The examples, against their words: every number that they state is worked out or measured here again. Two motors by a driver of
	  transistors and by an L293D, and two steppers, one that a counter of logic turns and one that a program of the reference computer turns.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const circuit = lookup("Circuit");
	const parts = lookup("Parts");
	const models = lookup("Models");
	const units = lookup("Units");
	const curves = lookup("Curves");
	const damage = lookup("Damage");
	const shafts = lookup("Shafts");
	const sweep = lookup("Sweep");
	const topology = lookup("Topology");
	const unwired = lookup("Unwired");
	const engine_class = lookup("Engine");
	const simulation_class = lookup("Simulation");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	const near = (label, value, expected, allowed, unit) => {
		const error = Math.abs(value - expected);
		return { label: label + " error", value: error, limit: allowed, unit: unit, passed: error <= allowed };
	};
	// The interface's narrow spaces as plain ones.
	const plain = (text) => String(text).replace(/\u202F|\u00A0/g, ' ');
	const says = (label, text, words) => check(label, plain(text).includes(words), plain(text).includes(words) ? "said" : plain(text), words);
	const rpm = 30 / Math.PI;

	// A document's part by its id.
	const named = (document, id) => {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	};

	// A supply across the A-max 16, with values for its load: V1 and M1.
	const across = (supply, values) => {
		const document = circuit.empty();
		for (const [type, x, y, rotation, given] of [["dc_voltage", 0, 0, 1, { voltage: supply }], ["ground", 0, 4, 0, {}], ["motor_amax16", 6, 0, 1, values || {}], ["ground", 6, 4, 0, {}]]) {
			const part = parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, given);
			document.parts.push(part);
		}
		document.wires.push({ id: "W1", points: [[0, 0], [6, 0]] });
		return document;
	};

	// A voltage across each winding of an AM1524, V1 across A and V2 across B, with values for its load: M1.
	const windings = (a, b, values) => circuit.sheet([
		["dc_voltage", 0, 0, 1, { voltage: a }], ["ground", 0, 4, 0], ["stepper_am1524", 6, 0, 0, values || {}], ["ground", 6, 2, 0],
		["dc_voltage", 8, 6, 1, { voltage: b }], ["ground", 8, 10, 0], ["ground", 10, 4, 0]
	], [[[0, 0], [6, 0]], [[8, 4], [8, 6]]]);

	/*
		A circuit run as the page runs it: { compiled, snapshot, damage, advance(until), reading(id), toggle(id), change(edit) }. damage:
		the sentences for the ratings passed (Parts.damage_text), [{ part, text, time, steady }]. change(edit) changes the document's values while it runs.
	*/
	const run = (document, step = 1e-4) => {
		const simulation = new simulation_class();
		const result = { document: document, compiled: circuit.compile(document), snapshot: null, damage: [], samples: [] };
		const found = topology.check(result.compiled.netlist);
		if (found.errors.length) throw new Error(found.errors[0].message);
		result.warnings = found.warnings;
		const send = (command) => {
			const answer = simulation.handle(structuredClone(Object.assign({ generation: 1 }, command)));
			if (!answer) return;
			result.snapshot = answer.message;
			if (answer.message.failure) throw new Error(answer.message.failure.message);
			for (let index = 0; index < answer.message.sample_times.length; index++) {
				const width = answer.message.probe_ids.length;
				result.samples.push({ time: answer.message.sample_times[index], values: answer.message.sample_values.slice(index * width, (index + 1) * width) });
			}
			for (const item of answer.message.passed) result.damage.push({ part: item.part, text: plain(parts.damage_text(parts.limits(named(document, item.part))[item.index], item.value, item.steady)), time: item.time, steady: item.steady });
		};
		const probes = [];
		for (const probe of document.probes) probes.push({ id: probe.id, terms: circuit.probe_terms(result.compiled, probe).terms });
		send({ type: "load", netlist: result.compiled.netlist, options: document.settings.options, max_step: step, probes: probes, limits: circuit.limits(result.compiled, document) });
		result.advance = (until) => send({ type: "advance", until: until, budget: Infinity });
		result.reading = (id) => {
			const { voltages, measurements } = result.snapshot;
			const { elements } = result.compiled.netlist;
			const measure = (name) => {
				for (let index = 0; index < elements.length; index++)
					if (elements[index].id === name) return { voltage: measurements[index * 3], current: measurements[index * 3 + 1], power: measurements[index * 3 + 2], second: measurements[elements.length * 3 + index] };
				return null;
			};
			const volts = [];
			for (const node of result.compiled.part_nodes.get(id)) volts.push(node > 0 ? voltages[node] : 0);
			return parts.reading(named(document, id), { measure: measure }, result.compiled.part_elements.get(id), volts);
		};
		result.toggle = (id) => {
			const part = named(document, id);
			part.values.closed = !part.values.closed;
			send({ type: "switch", id: result.compiled.part_elements.get(id)[0].id, closed: part.values.closed, waits: false });
		};
		result.change = (edit) => {
			const before = result.compiled.netlist;
			edit(document);
			result.compiled = circuit.compile(document);
			send({ type: "values", changes: engine_class.changes(before, result.compiled.netlist), waits: false });
		};
		return result;
	};

	/*
		An example opened as the page opens it, and run: { running, text, opens }: text, its words, those of its notes and of the list of
		examples; opens, the check that nothing in it is repaired, warned of, open or wrong on its breadboard, and that both of its views have the
		same connections. edit(document) changes it before it runs.
	*/
	const example = (id, step, edit) => {
		const document = circuit.example(id);
		const texts = [];
		for (const note of document.notes) texts.push(note.text.replaceAll('\n', ' '));
		for (const { id: listed, about } of circuit.examples)
			if (listed === id) texts.push(about);
		const { notes } = circuit.read(JSON.parse(JSON.stringify(document)));
		if (edit) edit(document);
		const running = run(document, step);
		const { bench, name_warnings, open_parts, missing } = running.compiled;
		// A circuit that is not on a breadboard has none of its mistakes.
		const counts = [notes, running.warnings, name_warnings, open_parts, bench ? bench.mistakes : [], bench ? bench.missing : [], missing];
		for (let index = 0; index < counts.length; index++) counts[index] = counts[index].length;
		return { running: running, text: texts.join(' '), opens: same("Repairs, warnings, open parts, mistakes on the breadboard and dashed lines", counts.join(' '), "0 0 0 0 0 0 0") };
	};

	// Two checks for a number that an example's words name: the words have it, and it is the engine's.
	const said = (checks, text, label, phrase, value, target, allowed, unit) => checks.push(says(label + ": the words", text, phrase), near(label, value, target, allowed, unit));

	// The parts of a motor's power (Parts, #motor_reading).
	const shares = ["heat", "friction", "load", "turning", "field"];
	const missing = (reading) => {
		let left = reading.power;
		for (const key of shares) left -= reading[key];
		return Math.abs(left);
	};

	return [
		{
			id: "motors_part",
			group: "Motors",
			title: "What a motor's panel shows",
			about: "The A-max 16 on 6 V, and on −6 V, with nothing on its shaft, a brake or a weight either way, one that holds it still and one that turns it back: its speed, current and torque, and where its power goes, against the closed form of its steady state. The parts of its power add up to it, at rest and while it speeds up and coasts. Each row of its panel has a value.",
			run: () => {
				const checks = [];
				const { motor } = models.motors["110043"];
				const friction = motor.constant * motor.no_load_current;
				const worst = { speed: 0, current: 0, torque: 0, heat: 0, friction: 0, load: 0, sum: 0 };
				for (const supply of [6, -6]) {
					for (const [brake, weight] of [[0, 0], [1e-3, 0], [0, 1e-3], [0, -1e-3], [1e-3, 1e-3], [5e-3, 0], [0, 5e-3], [2e-3, 4e-3]]) {
						const reading = run(across(supply, { brake: brake, weight: weight })).reading("M1");
						// What drives it at a standstill, but for what holds it, and so which way it turns.
						const drive = motor.constant * supply / motor.resistance - weight;
						const way = Math.abs(drive) > friction + brake ? Math.sign(drive) : 0;
						const torque = way === 0 ? motor.constant * supply / motor.resistance : weight + way * (friction + brake);
						const current = torque / motor.constant;
						const speed = way === 0 ? 0 : (supply - motor.resistance * current) / motor.constant;
						worst.speed = Math.max(worst.speed, Math.abs(reading.speed - speed * rpm));
						worst.current = Math.max(worst.current, Math.abs(reading.current - current));
						worst.torque = Math.max(worst.torque, Math.abs(reading.torque - torque));
						worst.heat = Math.max(worst.heat, Math.abs(reading.heat - motor.resistance * current * current));
						worst.friction = Math.max(worst.friction, Math.abs(reading.friction - friction * Math.abs(speed)));
						worst.load = Math.max(worst.load, Math.abs(reading.load - brake * Math.abs(speed) - weight * speed));
						worst.sum = Math.max(worst.sum, missing(reading), Math.abs(reading.turning), Math.abs(reading.field));
					}
				}
				checks.push(near("Its speed, 16 loads: largest", worst.speed, 0, 0.01, "rpm"), near("Its current", worst.current, 0, 1e-6, "ampere"), near("Its torque", worst.torque, 0, 1e-8, "newton_meter"), near("Its winding's heat", worst.heat, 0, 1e-6, "watt"), near("Its friction's", worst.friction, 0, 1e-6, "watt"), near("Its load's", worst.load, 0, 1e-6, "watt"), near("What is left of its power, and speeding up and field, which have ended", worst.sum, 0, 1e-12, "watt"));

				// A start, a change of load and a stop: what speeds it up is J ω dω/dt, by its torques.
				const starting = run(across(0, { inertia: 0.5 }), 2e-5);
				const load = motor.inertia + 0.5e-7;
				let apart = 0;
				let turning = 0;
				let most = 0;
				let least = 0;
				const follow = (until) => {
					for (let time = starting.snapshot.now; time < until; time += 1e-3) {
						starting.advance(time + 1e-3);
						const reading = starting.reading("M1");
						const { brake, weight } = named(starting.document, "M1").values;
						const speed = reading.speed / rpm;
						const net = motor.constant * reading.current - weight - Math.sign(speed) * (friction + brake);
						apart = Math.max(apart, missing(reading));
						turning = Math.max(turning, Math.abs(reading.turning - net * speed));
						most = Math.max(most, reading.turning);
						least = Math.min(least, reading.turning);
					}
				};
				follow(5e-3);
				starting.change((document) => named(document, "V1").values.voltage = 6);
				follow(0.05);
				starting.change((document) => named(document, "M1").values.brake = 2e-3);
				follow(0.1);
				starting.change((document) => named(document, "V1").values.voltage = 0);
				follow(0.2);
				checks.push(near("Speeding up, stopping: what is left of its power at 200 points", apart, 0, 1e-12, "watt"), near("What speeds it up against its torques times its speed", turning, 0, 1e-9, "watt"));
				// At half of its highest speed a start gives the shaft the most: V² / 4 R, but for its friction.
				checks.push(check("While it starts that is up to V² / 4 R, 1.08 W, and as it stops it gives back", most > 0.95 && most < 36 / 4 / motor.resistance && least < -0.5, units.format(most, "watt", 3) + ", " + units.format(least, "watt", 3), "0.95 W to 1.08 W, less than −0.5 W"));
				checks.push(near("An inertia of 0.5 g·cm² on its shaft: its element has", starting.compiled.part_elements.get("M1")[1].inertia, load, 1e-15, "none"));

				const part = named(across(6, { brake: 2.22e-3, inertia: 20 }), "M1");
				const reading = run(across(6, { brake: 1e-3 })).reading("M1");
				let empty = 0;
				for (const row of parts.live_rows(part))
					if (typeof reading[row.key] !== "number") empty++;
				checks.push(same("Its caption", plain(parts.caption(part)), "A-max 16, 6 V, brake 2.22 mN·m, inertia 20 g·cm²"), same("Rows of its panel without a value", empty, 0), same("On the board", plain(parts.display(part, reading)), "7534 rpm"), same("There, while it is too fast to draw", plain(parts.display(part, Object.assign({}, reading, { view: { angle: 0, fast: true } }))), "7534 rpm, too fast to draw"));
				return checks;
			}
		},
		{
			id: "motors_ratings",
			group: "Motors",
			title: "What a motor stands, and for how long",
			about: "A start and an hour at the torque that its datasheet allows for good do the A-max 16 no harm. Held still on 6 V it is damaged, and not before its winding is at 85 °C: after 37 s, by the datasheet's two thermal resistances and time constants, solved here as two thermal RC networks. The panel says that time. Held still from the start, it is so at once. With another load it is still the same motor.",
			run: () => {
				const checks = [];
				const card = models.motors["110043"];
				const { motor, heat, ratings } = card;
				const nominal = run(across(6, { brake: ratings.motor_torque }), 1);
				nominal.advance(3600);
				checks.push(same("An hour at 2.22 mN·m", nominal.damage.length, 0), same("Its warnings", parts.checks(named(nominal.document, "M1"), nominal.reading("M1")).length, 0));

				const starts = run(across(0, { brake: 2e-3, inertia: 10 }), 1e-4);
				let warned = 0;
				for (let round = 0; round < 5; round++) {
					for (const voltage of [6, 0]) {
						starts.change((document) => named(document, "V1").values.voltage = voltage);
						for (let count = 0; count < 20; count++) {
							starts.advance(starts.snapshot.now + 0.05);
							warned += parts.checks(named(starts.document, "M1"), starts.reading("M1")).length;
						}
					}
				}
				checks.push(same("Five starts in ten seconds, each past 0.7 A: damage, and warnings", starts.damage.length + ", " + warned, "0, 0"));

				// Its winding's temperature above the air, by its two resistances with their time constants, solved in steps of 1 ms.
				const current = 6 / motor.resistance;
				const power = motor.resistance * current * current;
				const steady = ratings.motor_torque / motor.constant + motor.no_load_current;
				const rise = motor.resistance * steady * steady * (heat.housing_air + heat.winding_housing);
				let winding = 0;
				let housing = 0;
				let hot = 0;
				while (winding + housing < rise) {
					winding += (power * heat.winding_housing - winding) / heat.winding_time * 1e-3;
					housing += (power * heat.housing_air - housing) / heat.motor_time * 1e-3;
					hot += 1e-3;
				}
				const held = run(across(6, {}), 0.01);
				held.advance(1);
				held.change((document) => named(document, "M1").values.brake = 5e-3);
				const issues = parts.checks(named(held.document, "M1"), Object.assign(held.reading("M1"), { heat: power, current: current }));
				checks.push(says("Held still, its panel", issues.length ? issues[0].message : "none", "It takes 723 mA, more than the 408 mA it stands for good. At that, by its datasheet's thermal data, its winding passes 85 °C, the most it stands, after about " + plain(units.format(hot, "second", 2)) + '.'));
				held.advance(1 + hot - 1);
				checks.push(same("A second before it is that hot", held.damage.length, 0));
				held.advance(200);
				const [first] = held.damage;
				checks.push(check("Damaged while it is held still", Boolean(first) && !first.steady && first.time > 1 + hot && first.time < 1 + 4 * hot, first ? units.format(first.time - 1, "second", 3) : "never", units.format(hot, "second", 3) + " to " + units.format(4 * hot, "second", 3)), says("It says", first ? first.text : "none", " W of heat for 56.8 s. At that, by its datasheet's thermal data, its winding passes 85 °C"));

				const from_start = run(across(6, { brake: 5e-3 }));
				checks.push(says("Held still from the start", from_start.damage.length ? from_start.damage[0].text : "none", "Its winding made 4.34 W of heat from the start. At that"));
				damage.clear();
				damage.take(from_start.compiled, from_start.snapshot.passed.length ? from_start.snapshot.passed : [{ part: "M1", index: 0, value: 4.34, time: 0, steady: true }], true);
				const was = damage.has("M1");
				named(from_start.document, "M1").values.brake = 0;
				damage.sync(circuit.compile(from_start.document));
				checks.push(same("Damaged, and still so without its load", was + ", " + damage.has("M1"), "true, true"));
				damage.clear();

				const fast = run(across(12, {}));
				const issue = parts.checks(named(fast.document, "M1"), fast.reading("M1"));
				checks.push(says("On 12 V", issue.length ? issue[0].message : "none", "It turns at 20400 rpm, faster than the 19000 rpm its datasheet recommends at most: its brushes wear faster."), same("Past that speed it is not damaged", fast.damage.length, 0));
				return checks;
			}
		},
		{
			id: "motors_probes",
			group: "Motors",
			title: "Probes on a motor's shaft, and a sweep of its load",
			about: "Its speed, torque and angle, probed while it runs: the numbers of its panel, and the angle its speed adds up to. A file keeps such probes and leaves out one that names no motor. On the schematic and beside a breadboard each has a place of its own on the motor. A sweep of its brake torque draws the straight line of its speed down to its torque held still.",
			run: () => {
				const checks = [];
				const { motor } = models.motors["110043"];
				const document = across(6, {});
				for (const kind of ["speed", "torque", "angle"]) document.probes.push({ id: 'P' + (document.probes.length + 1), kind: kind, part: "M1" });
				const running = run(document, 1e-5);
				running.advance(5e-3);
				running.change((edited) => named(edited, "M1").values.brake = 2e-3);
				running.advance(50e-3);
				const reading = running.reading("M1");
				const last = running.samples[running.samples.length - 1];
				let turned = 0;
				for (let index = 1; index < running.samples.length; index++) {
					const [before, after] = [running.samples[index - 1], running.samples[index]];
					turned += (before.values[0] + after.values[0]) / 2 * (after.time - before.time) * 6;
				}
				checks.push(same("Speed and torque, as its panel has them", (last.values[0] === reading.speed) + ", " + (last.values[1] === reading.torque), "true, true"), near("Its angle against its speed added up, " + plain(units.format(last.values[2], "degree", 6)), last.values[2], turned, 0.01, "degree"));
				const names = [];
				for (const probe of document.probes) names.push(plain(circuit.probe_label(running.compiled, document, probe)));
				checks.push(same("Their names", names.join(", "), "P1 · M1 speed, P2 · M1 torque, P3 · M1 angle"));

				const file = JSON.parse(JSON.stringify(document));
				file.probes.push({ id: "P4", kind: "speed", part: "V1" }, { id: "P5", kind: "angle", part: "M7" }, { id: "P6", kind: "torque" }, { id: "P7", kind: "asked_angle", part: "M1" });
				const read = circuit.read(file);
				checks.push(same("Read back", JSON.stringify(read.document.probes), JSON.stringify(document.probes)), same("What it says of the rest", read.notes.join(' '), "These probes of a motor's shaft or of a chip's temperature name no part of the circuit that has what they read, so they were left out: P4 (V1), P5 (M7), P6, P7 (M1)."));

				// Another part in its place (Editor.replace_part) keeps the probes of its pins, and no shaft.
				const replaced = JSON.parse(JSON.stringify(document));
				replaced.probes.push({ id: "P4", kind: "current", part: "M1", terminal: 1 });
				replaced.parts[replaced.parts.indexOf(named(replaced, "M1"))] = lookup("Library").replacement(named(replaced, "M1"), "resistor", replaced.parts);
				for (const probe of replaced.probes) probe.part = "R1";
				lookup("Blocks").prune(replaced);
				checks.push(same("With a resistor in its place", JSON.stringify(replaced.probes), JSON.stringify([{ id: "P4", kind: "current", part: "R1", terminal: 1 }])));

				const places = new Set();
				const pinned = { id: "P9", kind: "power", part: "M1" };
				for (const turn of [0, 1, 2, 3]) {
					named(document, "M1").rotation = turn;
					for (const probe of document.probes.concat(pinned)) places.add(turn + ": " + circuit.probe_place(document, probe).point.join(' '));
				}
				checks.push(same("Places of four probes on a motor turned four ways", places.size, 16));
				named(document, "M1").rotation = 1;
				named(document, "M1").values.brake = 0;

				const compiled = circuit.compile(document);
				const variable = curves.variable(curves.variables(document, compiled), { part: "M1", value: "brake" });
				const { plan, view, problem } = curves.plan(document, compiled, { inner: curves.entry(variable, 81), outer: null });
				if (!plan) throw new Error(String(problem));
				const curve = curves.curve(view, sweep.run(plan));
				let worst = 0;
				for (let index = 0; index < curve.x.length; index++) {
					const line = (6 - motor.resistance * (curve.x[index] / motor.constant + motor.no_load_current)) / motor.constant;
					worst = Math.max(worst, Math.abs(curve.ys[0][index] - Math.max(0, line) * rpm));
				}
				checks.push(same("The sweep goes to", plain(units.format(curve.x[curve.x.length - 1], "newton_meter", 3)), "4 mN·m"), near("Its speed at " + curve.x.length + " torques against the straight line", worst, 0, 0.01, "rpm"));
				return checks;
			}
		},
		{
			id: "motors_shaft",
			group: "Motors",
			title: "A shaft on the screen never seems to turn as it does not",
			about: "A shaft that turns more than a quarter turn from one picture to the next has no angle to show and is drawn as too fast; it has one again when it turns less than a sixth. So whatever its speed, from 0 to 400 turns for each picture, the turn that the eye takes, the shorter way round, is the real one. Paused, it stands at its real angle.",
			run: () => {
				const checks = [];
				let wrong = 0;
				let shown = 0;
				let hidden = 0;
				// Faster and slower again, both ways: each speed for a few pictures.
				const speeds = [];
				for (let step = 0; step < 400; step++) speeds.push(step * 0.01 * (1 + step / 100));
				for (let step = 399; step >= 0; step--) speeds.push(-speeds[step]);
				shafts.clear();
				let angle = 0;
				let time = 0;
				let last = null;
				for (const speed of speeds) {
					for (let picture = 0; picture < 3; picture++) {
						angle += speed * 2 * Math.PI;
						time += 1 / 60;
						const view = shafts.view("M1", time, angle, true);
						if (view.fast) hidden++;
						else {
							shown++;
							if (last && !last.fast) {
								// The way the eye takes between two pictures: the shorter.
								const seen = Math.atan2(Math.sin(view.angle - last.angle), Math.cos(view.angle - last.angle));
								if (Math.abs(seen - speed * 2 * Math.PI) > 1e-9 && picture > 0) wrong++;
							}
						}
						last = view;
					}
				}
				checks.push(same("Pictures that seem to turn another way or another speed", wrong, 0), check("Pictures with an angle, and too fast for one", shown > 100 && hidden > 1000, shown + ", " + hidden, "more than 100, more than 1000"));
				const step = (turns) => shafts.view("M1", time += 1 / 60, angle += turns * 2 * Math.PI, true).fast;
				shafts.clear();
				step(0);
				const answers = [step(0.24), step(0.26), step(0.2), step(0.17), step(0.16), step(0.2), step(-0.26), step(-0.1)];
				checks.push(same("Too fast from a quarter turn, and shown again below a sixth", answers.join(' '), "false true true true false false true false"));
				step(3.4);
				const paused = shafts.view("M1", time, angle, false);
				checks.push(same("Paused at its real angle", paused.fast + ' ' + (paused.angle === angle), "false true"));
				shafts.view("M1", time += 1, angle += 5, true);
				const again = shafts.view("M1", time, angle, true).fast;
				checks.push(same("Drawn twice from one snapshot, it is the same twice", again, true));
				const two = [shafts.view("X1/M1", 1, 0, true).fast, shafts.view("X1/M1", 1.1, 0.1, true).fast];
				checks.push(same("Another motor has its own", two.join(' '), "false false"));
				shafts.clear();
				return checks;
			}
		},
		{
			id: "motors_example",
			group: "Motors",
			title: "The example of a motor and a transistor does what its words say",
			about: "The numbers in the note and the description of the example are the engine's: the current of the start, the speed and the current it ends at, the voltage when it is switched off, with and without its diode, and how long the motor coasts. It opens with no repair, no warning and no mistake, and no part passes a rating, however early it is switched off; without D1, and with a 1N4001 in its place, Q1 does.",
			run: () => {
				const checks = [];
				const { running, text, opens } = example("motor", 5e-5);
				checks.push(opens);
				// Switched on, then off, with what P1, P2 and P3 read.
				const go = (result, length, after = 0.3) => {
					result.advance(1e-3);
					result.toggle("S1");
					const on = result.samples.length;
					result.advance(1e-3 + length);
					const off = result.samples.length;
					const settled = result.reading("M1");
					result.toggle("S1");
					result.advance(1e-3 + length + after);
					let peak = 0;
					let high = 0;
					let low = Infinity;
					let stands = null;
					for (let index = on; index < result.samples.length; index++) {
						const { time, values } = result.samples[index];
						if (index < off) peak = Math.max(peak, values[1]);
						else {
							high = Math.max(high, values[0]);
							if (stands === null && values[2] <= 0) stands = time - 1e-3 - length;
							// Once its winding's current has ended, and what that left ringing.
							if (time > 2e-3 + length) low = Math.min(low, values[0]);
						}
					}
					return { peak: peak, high: high, low: low, stands: stands, settled: settled };
				};
				const usual = go(running, 0.4);
				said(checks, text, "The current of its start", "0.63 A", usual.peak, 0.63, 0.005, "ampere");
				said(checks, text, "The current it ends at", "104 mA", usual.settled.current, 0.104, 0.0005, "ampere");
				said(checks, text, "Its speed", "8600 rpm", usual.settled.speed, 8600, 50, "rpm");
				said(checks, text, "P1 when it is switched off", "6.9 V", usual.high, 6.9, 0.05, "volt");
				said(checks, text, "How long it coasts", "0.14 s", usual.stands, 0.14, 0.005, "second");
				said(checks, text, "Where P1 rises from", "from 1 V back to 6 V", usual.low, 1, 0.05, "volt");
				checks.push(same("Damage", running.damage.length, 0));
				let harmed = 0;
				for (const length of [1e-4, 1e-3, 5e-3, 20e-3]) {
					const early = example("motor", 5e-5).running;
					go(early, length, 5e-3);
					harmed += early.damage.length;
				}
				checks.push(same("Damage when it is switched off 0.1 ms to 20 ms after its start", harmed, 0));

				const bare = example("motor", 5e-5, (document) => document.parts.splice(document.parts.indexOf(named(document, "D1")), 1)).running;
				said(checks, text, "P1 without D1", "64 V", go(bare, 0.4).high, 64, 1, "volt");
				checks.push(says("What that does to Q1", bare.damage.length ? bare.damage[0].part + ": " + bare.damage[0].text : "none", "Q1: Its collector-emitter voltage reached"));
				const slow = example("motor", 5e-5, (document) => named(document, "D1").type = "diode_1n4001").running;
				go(slow, 0.4, 5e-3);
				checks.push(says("What a 1N4001 in its place does to Q1", slow.damage.length ? slow.damage[0].part + ": " + slow.damage[0].text : "none", "Q1: Its emitter-base voltage reached"));
				return checks;
			}
		},
		{
			id: "motors_h_bridge",
			group: "Motors",
			title: "The H-bridge of four transistors does what its words say",
			about: "The example's switches in every way that its words name: M1 turns forwards and backwards as fast, coasts with all four open and is braked with the lower two closed, in the times and with the currents that the words give, and no part passes a rating. Both transistors of one side short the supply, which only its current limit holds, and are damaged; so are Q2 and Q3 when M1 is turned back at full speed.",
			run: () => {
				const checks = [];
				const { running, text, opens } = example("h_bridge", 1e-4);
				checks.push(opens);
				// Closes the switches of on and opens the others, then runs it for length: { peak: its largest current, stands: when its shaft first stood }.
				const go = (result, on, length) => {
					for (const id of ["S1", "S2", "S3", "S4"])
						if (named(result.document, id).values.closed && !on.includes(id)) result.toggle(id);
					for (const id of on)
						if (!named(result.document, id).values.closed) result.toggle(id);
					const from = result.snapshot.now;
					const first = result.samples.length;
					result.advance(from + length);
					let peak = 0;
					let stands = null;
					for (let index = first; index < result.samples.length; index++) {
						const { time, values } = result.samples[index];
						peak = Math.max(peak, Math.abs(values[1]));
						if (stands === null && values[2] === 0) stands = time - from;
					}
					return { peak: peak, stands: stands };
				};
				running.advance(1e-3);
				// Where the current of its start is at its highest.
				const start = go(running, ["S1", "S4"], 0.3e-3);
				said(checks, text, "What Q1 keeps of the supply at the start", "Q1 keeps 1.2 V", running.reading("Q1").voltage, 1.2, 0.05, "volt");
				said(checks, text, "What Q4 keeps", "Q4 0.6 V", running.reading("Q4").voltage, 0.6, 0.05, "volt");
				go(running, ["S1", "S4"], 0.3);
				const forwards = running.reading("M1").speed;
				said(checks, text, "Its speed forwards", "8800 rpm", forwards, 8800, 20, "rpm");
				said(checks, text, "How long it coasts", "it coasts for a second", go(running, [], 1.2).stands, 1.03, 0.03, "second");
				go(running, ["S2", "S3"], 0.3);
				const backwards = running.reading("M1").speed;
				checks.push(near("Its speed backwards against forwards", -backwards, forwards, 1, "rpm"));
				const braked = go(running, ["S2", "S4"], 0.2);
				said(checks, text, "Its current while it is braked", "0.45 A", braked.peak, 0.45, 0.01, "ampere");
				said(checks, text, "When it stands, braked", "it stands after 0.11 s", braked.stands, 0.11, 0.005, "second");
				checks.push(same("Damage so far", running.damage.length, 0), check("The current of its start", start.peak > 0.45 && start.peak < 0.55, units.format(start.peak, "ampere", 3), "450 mA to 550 mA"));
				const harmed = (result) => {
					const names = new Set();
					for (const { part } of result.damage) names.add(part);
					return Array.from(names).sort().join(' ');
				};
				go(running, ["S1", "S2"], 0.05);
				said(checks, text, "The supply's current when S1 and S2 are closed", "PS1 limits it to 1 A", Math.abs(running.reading("PS1").current), 1, 0.001, "ampere");
				checks.push(same("What that damages", harmed(running), "Q1 Q2"));

				// A start from the first moment on, whose first 1/60 s is all start, as a rating's average takes it.
				const turned = example("h_bridge", 1e-4).running;
				go(turned, ["S1", "S4"], 0.3);
				checks.push(same("Damage after a start from the first moment", turned.damage.length, 0));
				said(checks, text, "Its current when it is turned back at full speed", "it takes nearly 1 A", go(turned, ["S2", "S3"], 0.05).peak, 1, 0.03, "ampere");
				checks.push(same("What that damages", harmed(turned), "Q2 Q3"));
				return checks;
			}
		},
		{
			id: "motors_speed",
			group: "Motors",
			title: "The speed that a pulse width gives, as the example's words say",
			about: "The example of an L293D whose input a function generator pulses: the motor's voltage during a pulse, its speed at three widths and how much it follows each pulse, and its speed the other way with S1 closed. No part passes a rating, while it starts or is turned back.",
			run: () => {
				const checks = [];
				// Its speed over the last ten pulses of 0.2 s: { mean, ripple }, ripple the largest distance from the mean, and the voltage in the middle of the last pulse.
				const settle = (result) => {
					const until = result.snapshot.now + 0.2;
					result.advance(until);
					let area = 0;
					let least = Infinity;
					let most = -Infinity;
					let voltage = null;
					for (let index = 1; index < result.samples.length; index++) {
						const [before, after] = [result.samples[index - 1], result.samples[index]];
						if (before.time < until - 20e-3) continue;
						area += (before.values[2] + after.values[2]) / 2 * (after.time - before.time);
						least = Math.min(least, after.values[2]);
						most = Math.max(most, after.values[2]);
						if (after.time < until - 1.5e-3) voltage = after.values[0];
					}
					const mean = area / 20e-3;
					return { mean: mean, ripple: Math.max(most - mean, mean - least), voltage: voltage };
				};
				const { running, text, opens } = example("motor_speed", 1e-4);
				checks.push(opens);
				// After 0.2 s it is within 15 rpm of where it ends.
				const half = settle(running);
				said(checks, text, "Its voltage during a pulse", "4.2 V", half.voltage, 4.2, 0.03, "volt");
				said(checks, text, "Its speed at 1 ms", "4960 rpm", half.mean, 4960, 20, "rpm");
				said(checks, text, "How far it follows each pulse, of its speed", "within 1 %", half.ripple / half.mean, 0.009, 0.001, "none");
				running.toggle("S1");
				const back = settle(running);
				checks.push(says("The other way: the words", text, "backwards as fast"), near("Its speed backwards against forwards", -back.mean / half.mean, 1, 0.01, "none"), same("Damage", running.damage.length, 0));
				for (const [width, phrase, target] of [[1.5e-3, "6260 rpm", 6260], [0.5e-3, "3660 rpm", 3660]]) {
					const other = example("motor_speed", 1e-4, (document) => named(document, "FG1").values.width = width).running;
					said(checks, text, "Its speed at " + plain(units.format(width, "second")), phrase, settle(other).mean, target, 20, "rpm");
				}
				return checks;
			}
		},
		{
			id: "motors_stepper_part",
			group: "Motors",
			title: "What a stepper's panel shows, and what it stands",
			about: "The AM1524 with 0.25 A in one or both of its windings, either way: it stands at the angle that its currents ask for, eight of them half a step apart, and a weight pulls it back from there to where the torque of its currents is that of the weight and of its magnet. Its panel's rows have values, and its power is its windings' heat. Loaded with more than it holds it loses its steps, and the panel counts them, from then on. Its datasheet's 3.5 V across both windings do it no harm for an hour; at 6 V it is damaged, and not before its windings are at 130 °C, by two thermal RC networks solved step by step here. Its probes, in a file and on the sheet, and a sweep of its weight, which ends where it lets go.",
			run: () => {
				const checks = [];
				const { motor, heat, ratings } = models.motors["AM1524-0250"];
				const turn = 180 / Math.PI;
				const worst = { asked: 0, angle: 0, heat: 0, power: 0, torque: 0 };
				let behind = 0;
				for (const [a, b, asked] of [[1, 0, 0], [1, 1, 7.5], [0, 1, 15], [-1, 1, 22.5], [-1, 0, 30], [-1, -1, -22.5], [0, -1, -15], [1, -1, -7.5]]) {
					for (const weight of [0, 2e-3]) {
						const reading = run(windings(3.125 * a, 3.125 * b, { weight: weight })).reading("M1");
						// Half a period from where it starts, it may turn either way.
						const wanted = asked === 30 ? 30 * Math.sign(reading.asked_angle) : asked;
						const electrical = motor.pole_pairs * reading.angle / turn;
						const torque = motor.constant * 0.25 * (b * Math.cos(electrical) - a * Math.sin(electrical));
						worst.asked = Math.max(worst.asked, Math.abs(reading.asked_angle - wanted));
						if (weight === 0) worst.angle = Math.max(worst.angle, Math.abs(reading.angle - wanted));
						else if (reading.angle < wanted - 1 && reading.angle > wanted - 15) behind++;
						worst.heat = Math.max(worst.heat, Math.abs(reading.heat - motor.resistance * 0.0625 * (Math.abs(a) + Math.abs(b))));
						worst.power = Math.max(worst.power, Math.abs(reading.power - reading.heat), Math.abs(reading.speed));
						worst.torque = Math.max(worst.torque, Math.abs(reading.torque - torque), Math.abs(torque - weight - motor.detent * Math.sin(4 * electrical)));
					}
				}
				checks.push(near("The angle asked for, eight ways: largest", worst.asked, 0, 1e-6, "degree"), near("The angle it has without a load", worst.angle, 0, 1e-6, "degree"), same("Against 2 mN·m, less than a step behind", behind, 8), near("Its torque against its windings' and its load's", worst.torque, 0, 1e-9, "newton_meter"), near("Its windings' heat", worst.heat, 0, 1e-6, "watt"), near("Its power, all heat, and its speed", worst.power, 0, 1e-9, "watt"));

				const part = named(windings(3.125, 0, { brake: 1e-3, inertia: 5 }), "M1");
				const still = run(windings(3.125, 0)).reading("M1");
				let empty = 0;
				for (const row of parts.live_rows(part))
					if (typeof (row.index === undefined ? still[row.key] : still[row.key][row.index]) !== "number") empty++;
				checks.push(same("Its caption", plain(parts.caption(part)), "AM1524 0250, brake 1 mN·m, inertia 5 g·cm²"), same("Rows of its panel without a value", empty, 0), same("On the board", plain(parts.display(part, still)), "0.000°"), same("There, while it is too fast to draw", plain(parts.display(part, Object.assign({}, still, { angle: 1234.5, view: { angle: 0, fast: true } }))), "1235°, too fast to draw"), same("What it warns of", parts.checks(part, still).length, 0));

				// One winding alone: the other must have a voltage too, and without one the motor is left out (Unwired.js).
				const alone = windings(3.125, 0);
				alone.parts.splice(4);
				alone.wires.splice(1);
				const [left] = unwired.problems(circuit.compile(alone)).warnings;
				checks.push(says("With winding B on nothing", left ? left.message : "none", "M1's two windings do not touch each other, so each needs a path of its own: one that is not used needs one of its ends on ground."));
				alone.parts.push(Object.assign(parts.create("ground", 8, 4, alone.parts), { id: "GND9" }));
				const one = run(alone).reading("M1");
				checks.push(same("With one of its ends on ground", plain(parts.display(part, one)) + ", " + one.terminals[2] + " A", "0.000°, 0 A"));

				// Full steps, one each 20 ms, against a brake: volts, where the two windings go.
				const step = (result, count) => {
					for (let index = 0; index < count; index++) {
						const [a, b] = [named(result.document, "V1").values.voltage, named(result.document, "V2").values.voltage];
						result.change((document) => {
							named(document, "V1").values.voltage = -b;
							named(document, "V2").values.voltage = a;
						});
						result.advance(result.snapshot.now + 20e-3);
					}
				};
				const loaded = run(windings(3.125, 3.125, { brake: 2e-3 }));
				step(loaded, 9);
				const follows = loaded.reading("M1");
				checks.push(check("Nine steps against 2 mN·m: it is less than a step behind", follows.lost === 0 && Math.abs(follows.asked_angle - follows.angle) < 15, units.format(follows.angle, "degree", 4) + " of " + units.format(follows.asked_angle, "degree", 4), "142.5°, less than 15° behind"));
				loaded.change((document) => named(document, "M1").values.brake = 7e-3);
				step(loaded, 8);
				const stood = loaded.reading("M1");
				checks.push(same("Eight more against 7 mN·m, more than its holding torque: it turns", units.format(stood.angle - follows.angle, "degree", 3), units.format(0, "degree", 3)), same("Lost", stood.lost, 8), same("On the board", plain(parts.display(part, stood)), plain(units.readout(stood.angle, "degree", 4)) + ", 8 steps lost"));
				const issues = parts.checks(part, stood);
				checks.push(says("Its panel", issues.length ? issues[0].message : "none", "It has lost 8 steps since the run began: its currents asked for 262.5°, and its shaft has turned"));
				loaded.change((document) => named(document, "M1").values.brake = 2e-3);
				step(loaded, 4);
				const again = loaded.reading("M1");
				checks.push(same("Four more against 2 mN·m: turned, and lost for good", Math.round((again.angle - stood.angle) / 15) + ", " + again.lost, "4, 8"));

				const nominal = run(windings(3.5, 3.5), 1);
				nominal.advance(3600);
				checks.push(same("An hour at 3.5 V: damage, and warnings", nominal.damage.length + ", " + parts.checks(part, nominal.reading("M1")).length, "0, 0"));
				const warm = run(windings(3.7, 3.7), 1).reading("M1");
				checks.push(says("At 3.7 V, its panel", parts.checks(part, warm)[0].message, "Its windings take 296 mA and 296 mA, more than its datasheet gives for good: 250 mA, or 3.5 V, in both. At that, by its datasheet's thermal data, its winding stays below 130 °C, the most it stands."));
				// Its windings' temperature above the air's 20 °C, by its two resistances with their time constants, solved in steps of 1 ms.
				const power = 2 * 6 * 6 / motor.resistance;
				let winding = 0;
				let housing = 0;
				let hot = 0;
				while (winding + housing < ratings.winding_temperature - 20) {
					winding += (power * heat.winding_housing - winding) / heat.winding_time * 1e-3;
					housing += (power * heat.housing_air - housing) / heat.motor_time * 1e-3;
					hot += 1e-3;
				}
				const hard = run(windings(0, 0), 0.01);
				hard.advance(1);
				hard.change((document) => {
					named(document, "V1").values.voltage = 6;
					named(document, "V2").values.voltage = 6;
				});
				hard.advance(1 + hot - 1);
				checks.push(says("At 6 V, its panel", parts.checks(part, hard.reading("M1"))[0].message, "Its windings take 480 mA and 480 mA, more than its datasheet gives for good: 250 mA, or 3.5 V, in both. At that, by its datasheet's thermal data, its winding passes 130 °C, the most it stands, after about " + plain(units.format(hot, "second", 2)) + '.'), same("A second before it is that hot", hard.damage.length, 0));
				hard.advance(1 + 4 * hot);
				const [first] = hard.damage;
				checks.push(check("Damaged after it", Boolean(first) && !first.steady && first.time > 1 + hot && first.time < 1 + 4 * hot, first ? units.format(first.time - 1, "second", 3) : "never", units.format(hot, "second", 3) + " to " + units.format(4 * hot, "second", 3)), says("It says", first ? first.text : "none", " W of heat for 96 s. At that, by its datasheet's thermal data, its winding passes 130 °C"));

				const document = windings(3.125, 3.125);
				for (const kind of parts.types.stepper_am1524.motor) document.probes.push({ id: 'P' + (document.probes.length + 1), kind: kind, part: "M1" });
				const running = run(document);
				step(running, 2);
				const names = [];
				for (const probe of document.probes) names.push(plain(circuit.probe_label(running.compiled, document, probe)));
				const now = running.reading("M1");
				const scales = [];
				for (const probe of document.probes) scales.push(String(circuit.probe_scale(probe)));
				checks.push(same("Its two angles on one scale of the scope", scales.join(", "), "M1 angle, M1 angle, null, null"));
				checks.push(same("Its probes", names.join(", "), "P1 · M1 angle, P2 · M1 angle asked for, P3 · M1 speed, P4 · M1 torque"), same("What they read", Array.from(running.samples[running.samples.length - 1].values).join(' '), [now.angle, now.asked_angle, now.speed, now.torque].join(' ')), same("Read back from a file", JSON.stringify(circuit.read(JSON.parse(JSON.stringify(document))).document.probes), JSON.stringify(document.probes)));
				const places = new Set();
				for (const turned of [0, 1, 2, 3]) {
					named(document, "M1").rotation = turned;
					for (const probe of document.probes.concat({ id: "P9", kind: "power", part: "M1" })) places.add(turned + ": " + circuit.probe_place(document, probe).point.join(' '));
				}
				checks.push(same("Places of five probes on it turned four ways", places.size, 20));

				// A sweep of its weight: the angle at which each is held, and the end of it.
				const steady = windings(3.125, 3.125);
				steady.probes.push({ id: "P1", kind: "angle", part: "M1" }, { id: "P2", kind: "asked_angle", part: "M1" });
				const compiled = circuit.compile(steady);
				const variable = curves.variable(curves.variables(steady, compiled), { part: "M1", value: "weight" });
				const { plan, view, problem } = curves.plan(steady, compiled, { inner: curves.entry(variable, 141), outer: null });
				if (!plan) throw new Error(String(problem));
				checks.push(same("Its two angles on one scale in a sweep", view.traces[0].scale + ", " + view.traces[1].scale, "M1 angle, M1 angle"));
				const swept = sweep.run(plan);
				const torque = (angle) => Math.SQRT2 * motor.constant * 0.25 * Math.sin(Math.PI / 4 - motor.pole_pairs * angle) - motor.detent * Math.sin(4 * motor.pole_pairs * angle);
				let largest = 0;
				for (let angle = 0; angle > -Math.PI / motor.pole_pairs; angle -= 1e-5) largest = Math.max(largest, torque(angle));
				let apart = 0;
				let last = 0;
				for (let index = 0; index < swept.values.length; index++) {
					const angle = swept.curves[0].readings[0][index] / turn;
					if (!Number.isFinite(angle)) continue;
					last = swept.values[index];
					apart = Math.max(apart, Math.abs(torque(angle) - last));
				}
				checks.push(near("A sweep of its weight: at each angle its torque is that weight", apart, 0, 1e-9, "newton_meter"), check("It ends at its largest torque", last <= largest && last > largest - 2 * swept.values[1], units.format(last, "newton_meter", 4), "less than two of its steps under " + units.format(largest, "newton_meter", 4)), says("It says", swept.failure ? swept.failure.message : "none", "M1 has no angle to stand at there: its load is more than its currents and its magnet can hold"));
				return checks;
			}
		},
		{
			id: "motors_stepper",
			group: "Motors",
			title: "A stepper's sequence from two flip-flops does what its words say",
			about: "The example of a 74LS107A, a 74LS86, an L293D and an AM1524: ten clocks after its clear is let go M1 has turned ten steps, each time past its new angle by as much as the words say; with S1 open it turns back. From a standstill it follows 800 steps a second, and not 900. A brake of 4 mN·m, put on while it runs, does not stop it, and one of 4.5 mN·m does, and the steps that are lost come in fours. Nothing in it passes a rating.",
			run: () => {
				const checks = [];
				// The example, its clock at a frequency. Its flip-flops take the clock's falling edge, in the middle of a period, so S2 is let go soon after one has begun, and every count ends there too.
				const start = (frequency, edit) => {
					const result = example("stepper", Math.min(1e-3, 0.05 / frequency), (document) => {
						named(document, "FG1").values.frequency = frequency;
						if (edit) edit(document);
					});
					const { running } = result;
					let clocks = Math.ceil(0.02 * frequency) + 0.1;
					result.clock = (count) => {
						clocks += count;
						running.advance(clocks / frequency);
						return running.reading("M1");
					};
					result.before = result.clock(0);
					running.toggle("S2");
					return result;
				};
				const steps = (from, to) => Math.round((to.angle - from.angle) / 15);

				const { running, text, opens, before, clock } = start(10);
				let now = before;
				let past = 0;
				for (let count = 0; count < 10; count++) {
					const first = running.samples.length;
					now = clock(1);
					for (let index = first; index < running.samples.length; index++) past = Math.max(past, running.samples[index].values[1] - now.angle);
				}
				checks.push(opens);
				said(checks, text, "How far it turns in a second", "ten steps of 15° a second", now.angle - before.angle, 150, 0.5, "degree");
				said(checks, text, "How far it swings past where a step ends", "6.5° past each step", past, 6.5, 0.05, "degree");
				checks.push(says("How fast it is drawn: the words", text, "drawn five times slower"), same("How fast it is drawn", running.document.settings.rate, 0.2));
				running.toggle("S1");
				let then = clock(6);
				checks.push(says("S1: the words", text, "S1 turns it back"), same("Steps of six clocks with S1 open", steps(now, then), -6));
				running.toggle("S1");
				now = clock(1);
				running.change((document) => named(document, "M1").values.brake = 4e-3);
				then = clock(6);
				checks.push(says("A brake that it steps against: the words", text, "Against a brake of 4 mN·m it still steps"), same("Six clocks against 4 mN·m, put on while it runs", steps(now, then) + ", lost " + then.lost, "6, lost 0"), says("A brake that stops it: the words", text, "4.5 mN·m stop it"));
				running.change((document) => named(document, "M1").values.brake = 4.5e-3);
				then = clock(1);
				now = clock(8);
				checks.push(same("Eight against 4.5 mN·m, after one that it was on its way to", steps(then, now) + ", lost " + now.lost, "0, lost 8"), says("How many it loses: the words", text, "It loses steps in fours"));
				checks.push(same("Damage", running.damage.length, 0));

				const fast = start(800);
				const kept = fast.clock(160);
				said(checks, text, "The fastest it follows", "it keeps up with 800 steps a second", kept.angle - fast.before.angle, 2400, 15, "degree");
				const faster = start(900);
				const lost = faster.clock(100);
				checks.push(says("Faster: the words", text, "at 900 it only trembles"), check("100 clocks at 900 a second: less than two steps, and the rest lost, in fours", Math.abs(steps(faster.before, lost)) <= 2 && lost.lost % 4 === 0 && lost.lost >= 96, steps(faster.before, lost) + ", lost " + lost.lost, "within 2, and 96 or more"));
				checks.push(same("Damage at 800 and 900", fast.running.damage.length + faster.running.damage.length, 0));
				return checks;
			}
		},
		{
			id: "motors_computer",
			group: "Motors",
			title: "The reference computer turns a stepper, as its words say",
			about: "The example of the reference computer, an L293D and an AM1524, with its program for full steps and with the one for half steps: the numbers it shows, the clocks between them, and how far each turns its motor, against the words. Its clock runs ten times as fast here as in the example, which leaves the motor 50 ms for a step, and no number changes. Nothing in it passes a rating.",
			run: () => {
				const checks = [];
				// A program, played for count numbers: each number that it shows after the reset's 0, how many clocks after the one before it came, and of M1's angle in the last 20 ms before the next its mean and how far it swings from it.
				const play = (program, count) => {
					const result = example("computer_stepper", 1e-3, (document) => {
						const { parts: with_program, computer } = lookup("ComputerCircuits").stepper(program);
						document.parts = with_program;
						document.computer = computer;
						document.probes.push({ id: "P1", kind: "angle", part: "M1" });
						named(document, "OSC").values.frequency *= 10;
					});
					const { running } = result;
					const { frequency } = named(running.document, "OSC").values;
					Object.assign(result, { numbers: [], clocks: [], angles: [], swings: [] });
					let number = 0;
					let since = 0;
					for (let clock = 1; result.angles.length < count && clock < 1000; clock++) {
						const before = running.samples.length;
						running.advance(clock / frequency);
						let shown = '';
						for (const bit of circuit.logic_values(running.compiled, "OUT_NOW", running.snapshot).values[0]) shown = "UX01"[bit] + shown;
						const value = parseInt(shown, 2);
						if (value === number) continue;
						if (number !== 0) {
							let area = 0;
							let least = Infinity;
							let most = -Infinity;
							let index = before - 1;
							const last = running.samples[index].time;
							for (; running.samples[index].time > last - 20e-3; index--) {
								const [earlier, later] = [running.samples[index - 1], running.samples[index]];
								area += (earlier.values[0] + later.values[0]) / 2 * (later.time - earlier.time);
								least = Math.min(least, later.values[0]);
								most = Math.max(most, later.values[0]);
							}
							result.angles.push(area / (last - running.samples[index].time));
							result.swings.push((most - least) / 2);
						}
						result.numbers.push(value);
						result.clocks.push(clock - since);
						since = clock;
						number = value;
					}
					return result;
				};
				// The largest distance of the angles from equal turns that start at first.
				const uneven = (angles, first, turn) => {
					let worst = 0;
					for (const [index, angle] of angles.entries()) worst = Math.max(worst, Math.abs(angle - first - index * turn));
					return worst;
				};

				const full = play("full_steps", 9);
				const { text } = full;
				checks.push(full.opens, says("Its numbers: the words", text, "Its program shows 10, 6, 5 and 9, again and again."), same("Its numbers", full.numbers.slice(0, 9).join(' '), "10 6 5 9 10 6 5 9 10"));
				checks.push(says("How far each turns it: the words", text, "The next number turns M1 by 15°."), near("Nine angles, from 7.5° on in steps of 15°: largest", uneven(full.angles, 7.5, 15), 0, 0.01, "degree"));
				checks.push(says("Its clocks: the words", text, "two instructions of five clocks each, so at OSC's 20 Hz M1 steps twice a second; the jump back takes five more"), same("Clocks between its numbers", full.clocks.slice(1, 9).join(' '), "10 10 10 15 10 10 10 15"), same("OSC's frequency", named(circuit.example("computer_stepper"), "OSC").values.frequency, 20));
				const half = play("half_steps", 17);
				checks.push(says("Half steps: the words", text, "Half steps too: eight numbers, and 7.5° for each"), same("Its numbers", half.numbers.slice(0, 17).join(' '), "10 2 6 4 5 1 9 8 10 2 6 4 5 1 9 8 10"), same("Clocks between them", Array.from(new Set(half.clocks.slice(1))).join(' '), "10"), near("17 angles, from 7.5° on in steps of 7.5°, each the middle of its swing: largest", uneven(half.angles, 7.5, 7.5), 0, 0.3, "degree"));
				let calm = 0;
				let swinging = Infinity;
				for (const [index, swing] of half.swings.entries()) {
					if (index % 2 === 0) calm = Math.max(calm, swing);
					else swinging = Math.min(swinging, swing);
				}
				checks.push(says("One winding: the words", text, "In between one winding holds M1 alone, and nothing here brakes its swing"), check("Its swing 30 ms after a number, with both windings on and with one", calm < 0.05 && swinging > 1, units.format(calm, "degree", 2) + ", " + units.format(swinging, "degree", 2), "less than 0.05°, more than 1°"));
				checks.push(same("Damage", full.running.damage.length + half.running.damage.length, 0));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
