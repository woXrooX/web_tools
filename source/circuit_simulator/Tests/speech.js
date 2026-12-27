/*
	circuit_simulator: tests of what is said aloud (roadmap step 9.7; Units.words, Speech.js, Narrator.js), run by run.js in Node.

	What a sentence has to be is written out by hand. Every type of part, every unit and every example is gone through for what a voice would leave out or stumble over: a sign, a unit's symbol, an end without a name of its own. What is said
	when is tried with a page that is a few lines of data, and that keeps what it is told to say as Announcer.js does: of one kind only the newest. That a screen reader reads it out was tried with one (protocol: MANUAL TESTS).
*/
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const [blocks, breadboard, circuit, narrator, parts, speech, stops, units] = [lookup("Blocks"), lookup("Breadboard"), lookup("Circuit"), lookup("Narrator"), lookup("Parts"), lookup("Speech"), lookup("Stops"), lookup("Units")];
	const { check, same, board } = draw.tools(lookup);
	const opened = (id) => circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;
	const plain = (text) => text.replace(/[\u00a0\u2009\u202f]/g, ' ');
	// What a voice may leave out or spell: symbols of units with their prefixes, signs, and what stands for nothing.
	const silent = /[Ω°µ%·±−×–√²³⁻¹…]|(^|[^\w.])[-+]?\d[\d.]* [fpnumkMGT]?(V|A|F|H|W|C|J|K|S|Hz)\b|(^| )[-+]\d|undefined|null|NaN|\[object| {2}| ,|,,|\.\./;

	// What is said of a change of a circuit: change(document) makes it.
	const told_of = (document, change, on_breadboard = false) => {
		const before = speech.glance(document);
		change(document);
		return plain(speech.changes(speech.compare(before, document), document, on_breadboard));
	};
	const copy = (document) => circuit.read(JSON.parse(JSON.stringify(document))).document;

	return [
		{
			id: "speech_values",
			group: "Said aloud",
			title: "Values in words",
			about: "A value's unit and sign are said in full, as a screen reader may spell mA, or leave Ω out: one ohm, two ohms, kilohm and megohm with one o, minus before a number below 0. What only looks like a unit stays as it is.",
			run: () => {
				const checks = [];
				for (const [text, words] of [
					["4.7 kΩ", "4.7 kilohms"], ["1 kΩ", "1 kilohm"], ["1 MΩ", "1 megohm"], ["1 Ω", "1 ohm"], ["10 mΩ", "10 milliohms"], ["15.8 mA", "15.8 milliamperes"], ["-5 V", "minus 5 volts"], ["-1 V", "minus 1 volt"], ["2.2 µF", "2.2 microfarads"], ["100 nH", "100 nanohenries"],
					["1 kHz", "1 kilohertz"], ["27 °C", "27 degrees Celsius"], ["90°", "90 degrees"], ["37.5 %", "37.5 percent"], ["8596 rpm", "8596 turns per minute"], ["-3 dB", "minus 3 decibels"], ["1e-15 A", "1e-15 amperes"], ["1 mA and 2 V", "1 milliampere and 2 volts"], ["t = 3.2 ms", "t = 3.2 milliseconds"],
					["2N2222A", "2N2222A"], ["BB400", "BB400"], ["R1 end 2", "R1 end 2"], ["Red LED 5 mm", "Red LED 5 millimeters"], ["A12", "A12"], ["0x5 A", "0x5 A"]
				]) checks.push(same(text, units.words(text), words));
				// Every unit with every prefix that it takes, as the interface writes it.
				const wrong = [];
				let count = 0;
				for (const unit of Object.keys(units.symbols)) {
					if (!units.symbols[unit] || ["logic", "word", "count", "ratio", "none"].includes(unit)) continue;
					for (let power = -15; power <= 12; power += 3)
						for (const value of [Math.pow(10, power), -4.7 * Math.pow(10, power)]) {
							const text = plain(units.format(value, unit));
							const said = units.words(text);
							count++;
							if (silent.test(said) || said === text) wrong.push(text + ": " + said);
						}
				}
				checks.push(check("Values of every unit", count > 400, count, "> 400"), same("With a sign that is not said", wrong.slice(0, 4).join("; ") || "none", "none"));
				for (const [text, words] of [["R1 · 1 kΩ", "R1, 1 kilohm"], ["P1  4.995 V", "P1, 4.995 volts"], ["5 V − 2 V", "5 volts minus 2 volts"], ["Q\u0305", "not Q"], ["Current –", "Current no value"], ['–', "no value"], ["I–V curve", "I–V curve"], ["0 V…5 V, 1 kHz", "0 volts to 5 volts, 1 kilohertz"], ["-10 V…10 V", "minus 10 volts to 10 volts"], ["+5V", "plus 5V"], ["Q[3..0]", "Q 3 to 0"], ["a gain of -10", "a gain of minus 10"], ["G5V-2", "G5V-2"], ["Import…", "Import…"], [" one \n two ", "one two"]]) checks.push(same('“' + text.trim().replace(/\n/g, ' ') + '”', speech.aloud(text), words));
				checks.push(same("A chip's pins, which are no values", speech.aloud(speech.readings([{ label: "3 A", text: '0' }, { label: "5 C", text: "1, 4.47 V" }, { label: "Current", text: "3 A" }])), "pin 3, A 0, pin 5, C 1, 4.47 volts, current 3 amperes"));
				for (const [whole, first] of [["It is shorted: at most 5.3 A flow in R1.2. Take it out.", "It is shorted: at most 5.3 A flow in R1.2."], ["Is it on? No.", "Is it on?"], ["No end", "No end"]]) checks.push(same("The first sentence of " + whole, speech.first_sentence(whole), first));
				return checks;
			}
		},
		{
			id: "speech_parts",
			group: "Said aloud",
			title: "Every kind of part, and its ends",
			about: "What each type of part is called, with its value or the state that its symbol shows, and what each of its ends is called: by what it is, as plus end, anode or collector, and every end of a part by a name of its own, but for pins that have one name on the package itself.",
			run: () => {
				const checks = [];
				const wrong = [];
				let ends = 0;
				for (const type of Object.keys(parts.types)) {
					const part = parts.create(type, 0, 0, []);
					const said = speech.part(part);
					if (!said.startsWith(part.id + ", ")) wrong.push(type + ": begins with another name");
					if (silent.test(speech.aloud(said)) && part.type !== "behavioral") wrong.push(speech.aloud(said));
					const names = new Map();
					const pins = parts.pin_names(part);
					for (let index = 0; index < parts.terminals(part).length; index++) {
						ends++;
						const name = speech.end(part, index);
						if (silent.test(name) || /[+]|, \\d+$/.test(name) || name === part.id + ' ') wrong.push(type + ": " + name);
						const other = names.get(name);
						if (other !== undefined && !(pins && pins[other] === pins[index])) wrong.push(type + ": two ends are " + name);
						names.set(name, index);
					}
				}
				checks.push(check("Ends", ends > 250, ends, "> 250"), same("A name that a voice would not say, or that says too little", wrong.slice(0, 4).join("; ") || "none", "none"));
				const of = (type, values, change = {}) => {
					const part = Object.assign(parts.create(type, 0, 0, []), change);
					Object.assign(part.values, values);
					return part;
				};
				for (const [part, words] of [
					[of("resistor", { resistance: 4700 }), "R1, resistor, 4.7 kΩ"], [of("toggle", { closed: true }), "S1, switch, closed"], [of("toggle", { closed: false }), "S1, switch, open"], [of("button", { closed: true }), "S1, push button, pressed"], [of("logic_input", { on: true }), "IN1, logic input, 1"],
					[of("logic_pull", { way: "down" }), "PULL1, logic pull-up or pull-down, down"], [of("led_red", {}), "D1, LED red, Red LED 5 mm"], [of("diode_1n4148", {}), "D1, diode 1N4148"], [of("ground", {}), "GND1, ground"]
				]) checks.push(same(part.type, plain(speech.part(part)), words));
				for (const [part, words] of [[of("battery_9v", {}), "BT1 plus end, BT1 minus end"], [of("led_red", {}), "D1 anode, D1 cathode"], [of("capacitor_electrolytic", {}), "C1 plus end, C1 minus end"], [of("dc_current", {}), "I1 in, I1 out"], [of("potentiometer", {}), "RV1 end 1, RV1 wiper, RV1 end 3"], [of("npn_2n2222a", {}), "Q1 base, Q1 collector, Q1 emitter"], [of("logic_d_flipflop", {}), "U1 D, U1 clock, U1 Q, U1 not Q"]]) {
					const names = [];
					for (let index = 0; index < parts.terminals(part).length; index++) names.push(speech.end(part, index));
					checks.push(same("The ends of " + part.type, names.join(", "), words));
				}
				for (const [part, words] of [[of("led_red", {}), "anode at the left, cathode at the right"], [of("led_red", {}, { rotation: 1 }), "anode at the top, cathode at the bottom"], [of("led_red", {}, { rotation: 2 }), "anode at the right, cathode at the left"], [of("npn_2n2222a", {}, { rotation: 3, flip: true }), "turned by 270 degrees, flipped"]]) checks.push(same("How it lies, turned by " + part.rotation * 90 + '°', speech.facing(part), words));
				return checks;
			}
		},
		{
			id: "speech_places",
			group: "Said aloud",
			title: "What is where",
			about: "What the cursor is on, in the order in which a press there takes it, a wire by what it joins, a probe by what it clips on, and a hole of the breadboard by its name, its strip and what is in it. Then everything of every example.",
			run: () => {
				const checks = [];
				const document = board([["resistor", 0, 0], ["resistor", 8, 0], ["ground", 12, 0]], [[[4, 0], [8, 0]], [[0, 0], [0, 6]]]);
				document.probes.push({ id: "P1", x: 6, y: 0 }, { id: "P2", kind: "current", part: "R1", terminal: 1 });
				document.notes.push({ id: "N1", x: 20, y: 20, text: "Here" });
				for (const [point, words] of [[[4, 0], "R1 end 2, wire W1, at 4, 0"], [[6, 0], "P1, voltage probe at wire W1, wire W1, at 6, 0"], [[2, 0], "R1, resistor, 1 kΩ, at 2, 0"], [[12, 0], "R2 end 2, GND1, ground, at 12, 0"], [[0, 3], "wire W2, at 0, 3"], [[-3, 9], "nothing, at minus 3, 9"]]) checks.push(same("At " + point.join(", "), plain(speech.at(document, point)), words));
				for (const [id, words] of [["W1", "wire W1 from R1 end 2 to R2 end 1"], ["W2", "wire W2 from R1 end 1 to a loose end at 0, 6"], ["P1", "P1, voltage probe at wire W1"], ["P2", "P2, current probe on R1"], ["N1", "note: Here"], ["R9", '']]) checks.push(same(id || "Nothing", speech.thing(document, id), words));
				for (const [names, words] of [[[], ''], [["R1"], "R1"], [["R1", "R2"], "R1 and R2"], [["R1", "R2", "R3"], "R1, R2 and R3"], [["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"], "R1, R2, R3, R4, R5 and 3 more"]]) checks.push(same(names.length + " names", speech.list(names), words));
				checks.push(same("What a sheet holds", speech.view(document), "Schematic: 3 parts, 2 wires, 2 probes and 1 note"), same("Nothing on it", speech.view(circuit.empty()), "Schematic: nothing yet"));

				const both = opened("two_views");
				const wiring = breadboard.wiring(both, circuit.connections(both), null);
				const at = (label) => {
					for (const lead of wiring.leads)
						if (lead.hole && breadboard.hole_label(both, lead.hole) === label) return speech.at_hole(both, wiring, [lead.hole.x, lead.hole.y]);
					return null;
				};
				checks.push(same("R1's hole", at("H10"), "H10, R1 end 1"), same("An LED's", at("D18"), "D18, D1 anode"));
				const names = [];
				for (const part of both.parts) names.push(part.id + ' ' + speech.holes(both, part));
				checks.push(same("Where the parts are", names.join("; "), "BT1 in bottom+ 23 and bottom− 25; GND1 beside the breadboard; S1 in H5, H6 and H7; R1 in H10 and H14; D1 in D18 and D19; GND2 beside the breadboard"));
				checks.push(same("The breadboard's view", speech.view(both, true), "Breadboard: 1 breadboard, 4 parts on it, 2 beside it and 3 jumpers"), same("Beside it", speech.at_hole(both, wiring, [-50, -50]), "no hole"));

				const wrong = [];
				let count = 0;
				for (const { id } of circuit.examples) {
					const example = opened(id);
					for (const list of [example.parts, example.wires, example.probes, example.boards, example.jumpers])
						for (const item of list) {
							count++;
							const said = speech.aloud(speech.thing(example, item.id));
							if (!said || (silent.test(said) && item.type !== "behavioral" && !/[()]/.test(said))) wrong.push(id + ": " + item.id + ": " + said);
						}
				}
				checks.push(check("Things of the examples", count > 3000, count, "> 3000"), same("Said with a sign that is not heard", wrong.slice(0, 3).join("; ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "speech_list",
			group: "Said aloud",
			title: "The list of what a board shows",
			about: "For whoever has no keyboard each board has a list inside its canvas: a line for each thing, in the order of the keys, a part with what its two or three ends are on, or on the breadboard with its holes. Every example's lists are gone through on both views.",
			run: () => {
				const checks = [];
				const document = board([["resistor", 0, 0], ["ground", 4, 0], ["npn_2n2222a", 12, 0], ["timer_tlc555", 24, 0]]);
				document.notes.push({ id: "N1", x: 0, y: 10, text: "Here" });
				const nets = (sheet) => {
					const { node_of } = circuit.compile(sheet);
					return ([x, y]) => {
						const node = node_of.get(circuit.key(x, y));
						return node === undefined || node < 0 ? "not connected" : "node " + node;
					};
				};
				const both = opened("two_views");
				for (const [sheet, id, words] of [
					[both, "R1", "R1, resistor, 470 Ω: end 1 on node 2, end 2 on node 3"], [document, "R1", "R1, resistor, 1 kΩ: end 1 not connected, end 2 on node 0"], [document, "GND1", "GND1, ground"], [document, "N1", "note: Here"],
					[document, "Q1", "Q1, transistor 2N2222A: base not connected, collector not connected, emitter not connected"]
				]) checks.push(same(id, plain(speech.item(sheet, id, false, nets(sheet))), words));
				checks.push(same("A chip, whose panel has its pins", speech.item(document, "U1", false, nets(document)).includes(':'), false));
				checks.push(same("On the breadboard", plain(speech.item(both, "R1", true, null)), "R1, resistor, 470 Ω, in H10 and H14"), same("Beside it", speech.item(both, "GND1", true, null), "GND1, ground, beside the breadboard"));
				const wrong = [];
				let count = 0;
				for (const { id } of circuit.examples) {
					const example = opened(id);
					const of_nets = circuit.compile(example);
					const name = ([x, y]) => of_nets.node_of.has(circuit.key(x, y)) ? "a net" : "not connected";
					const wiring = example.boards.length ? breadboard.wiring(example, circuit.connections(example), null) : null;
					for (const [breadboarded, list] of [[false, stops.drawn(example)], [true, wiring ? stops.laid(example, wiring.spots, new Map()) : []]])
						for (const stop of list) {
							count++;
							const said = speech.aloud(speech.item(example, stop.id, breadboarded, name));
							if (!said || /undefined|null|NaN|\[object/.test(said)) wrong.push(id + ": " + stop.id + ": " + said);
						}
				}
				checks.push(check("Lines of every example", count > 1500, count, "> 1500"), same("Without words", wrong.slice(0, 4).join("; ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "speech_changes",
			group: "Said aloud",
			title: "What an edit did",
			about: "Found by comparing the sheet with how it was, so an edit, an undo, a paste and a drag tell the same: what is gone, what is new and where, what is another now. Wires that only follow a part are not told.",
			run: () => {
				const checks = [];
				const document = board([["resistor", 0, 0], ["resistor", 8, 0], ["toggle", 0, 10]], [[[4, 0], [8, 0]]]);
				const [first, , toggle] = document.parts;
				const before = copy(document);
				const step = (label, change, words) => checks.push(same(label, told_of(document, change), words));
				step("Nothing", () => {}, '');
				step("A new part", () => document.parts.push(parts.create("capacitor", 20, 0, document.parts)), "Added C1, capacitor, 1 µF, at 22, 0.");
				step("One that touches another", () => document.parts.push(parts.create("led_red", 12, 0, document.parts)), "Added D1, LED red, Red LED 5 mm, at 14, 0. D1 anode is on R2 end 2.");
				step("A wire", () => document.wires.push({ id: "W2", points: [[16, 0], [20, 0]] }), "Added wire W2 from D1 cathode to C1 end 1.");
				step("A value", () => first.values.resistance = 2200, "R1, resistor, 2.2 kΩ.");
				step("A part moved, and its wire with it", () => {
					first.y = 2;
					document.wires[0].points = [[4, 2], [8, 2], [8, 0]];
				}, "R1 at 2, 2.");
				step("A wire alone", () => document.wires[0].points = [[4, 2], [6, 2], [6, 0], [8, 0]], "wire W1 from R1 end 2 to R2 end 1.");
				step("One turned", () => first.rotation = 1, "R1 turned, end 1 at the top, end 2 at the bottom, at 0, 4.");
				step("Two moved", () => {
					first.x++;
					toggle.x++;
				}, "Moved R1 and S1.");
				step("Two with other values", () => {
					first.values.resistance = 100;
					document.parts[1].values.resistance = 100;
				}, "Changed R1 and R2.");
				step("A part and its wire gone", () => {
					document.parts.splice(1, 1);
					document.wires.shift();
				}, "Removed R2 and 1 wire.");
				step("A wire gone", () => document.wires.pop(), "Removed wire W2.");
				step("A note", () => document.notes.push({ id: "N1", x: 3, y: 4, text: "Look here." }), "Added note: Look here.");
				step("The note moved", () => document.notes[0].x = 5, "Note at 5, 4.");
				step("Its text changed", () => document.notes[0].text = "And here", "note: And here.");
				const long = [];
				for (let count = 0; count < 8; count++) long.push(parts.create("resistor", 30, 4 * count, document.parts.concat(long)));
				step("Eight at once", () => document.parts.push(...long), "Added 8 things.");
				checks.push(same("Back at the start, by an undo", plain(speech.changes(speech.compare(speech.glance(document), before), before)).startsWith("Removed "), true));

				const bench = opened("two_views");
				checks.push(same("On the breadboard, by its holes", told_of(bench, () => {
					for (const part of bench.parts)
						if (part.id === "R1") for (const lead of part.place.leads) lead[1]++;
				}, true), "R1 in G10 and G14."));
				checks.push(same("A jumper", told_of(bench, () => bench.jumpers.pop(), true), "Removed jumper J3."));
				return checks;
			}
		},
		{
			id: "speech_narrator",
			group: "Said aloud",
			title: "What is said, and when",
			about: "A session on a page made of data: what is selected says what it is and what it reads, a new part is told once though it is selected too, new readings follow once the circuit is solved again, an error is urgent, and its end is told. What a person types is left to the screen reader, which says it as it is typed.",
			run: () => {
				const checks = [];
				const document = board([["resistor", 0, 0], ["toggle", 8, 0], ["button", 8, 6]]);
				const state = { selection: [], rows: [], warnings: [], items: [], typing: false, waits: false, running: false, breadboard: false, both: false, focused: false };
				let waiting = new Map();
				const page = {
					say: (kind, words, urgent = false) => {
						waiting.delete(kind);
						waiting.set(kind, { words: words, urgent: urgent });
					},
					sheet: () => document, breadboard: () => state.breadboard, both: () => state.both, focused: () => state.focused, selection: () => state.selection, rows: () => state.rows, warnings: () => state.warnings, place: () => "It is here.", net: (net, node) => net ? "net " + net.join() : "strip " + node,
					items: () => state.items, name: () => "My circuit", trail: () => null, time: () => "t = 5 ms", state: () => state.running ? "1 ms per second" : "paused", measured: () => '', placing: () => "a resistor, 1 kΩ", typing: () => state.typing, waits: () => state.waits
				};
				// What waits to be said, in one line, "!" before what is urgent.
				const said = () => {
					const told = [];
					let hurried = false;
					for (const { words, urgent } of waiting.values()) {
						const text = typeof words === "function" ? words() : words;
						if (!text) continue;
						told.push(text);
						hurried = hurried || urgent;
					}
					waiting = new Map();
					return (hurried ? "! " : '') + plain(told.join(' '));
				};
				const step = (label, act, words) => {
					act();
					checks.push(same(label, said(), words));
				};
				const select = (...ids) => {
					state.selection = ids;
					narrator.selected();
				};
				narrator.start(page);
				const [resistor, toggle, button] = document.parts;
				state.items = [{ kind: "warning", title: "Warning", lines: ["One from before."], names: [] }];
				step("The page opens", () => narrator.opened(true), '');
				step("What was wrong then is no news", () => narrator.status(state.items), '');
				state.rows = [{ label: "Voltage", text: "5 V" }, { label: "Current", text: "5 mA" }, { label: "Power", text: "25 mW" }, { label: "Voltage, end 1", text: "5 V" }, { label: "Voltage, end 2", text: "0 V" }, { label: "Nets", text: "node 1, ground", more: true }];
				step("R1 is selected", () => select("R1"), "R1, resistor, 1 kΩ. Voltage 5 V, current 5 mA, power 25 mW, voltage, end 1 5 V.");
				step("Another value, while it runs", () => {
					resistor.values.resistance = 2000;
					narrator.changed(true);
				}, "R1, resistor, 2 kΩ.");
				state.rows = [{ label: "Voltage", text: "5 V" }, { label: "Current", text: "2.5 mA" }];
				step("Once that is solved", () => narrator.solved(), "Voltage 5 V, current 2.5 mA.");
				step("A snapshot after that says nothing", () => narrator.solved(), '');
				state.waits = true;
				step("Another value, while it stands", () => {
					resistor.values.resistance = 1000;
					narrator.changed(true);
				}, "R1, resistor, 1 kΩ. It acts once the circuit runs.");
				state.waits = false;
				step("A part is placed, and selected", () => {
					document.parts.push(parts.create("capacitor", 20, 0, document.parts));
					narrator.changed();
					select("C1");
				}, "Added C1, capacitor, 1 µF, at 22, 0. Voltage 5 V, current 2.5 mA.");
				step("In the other order too", () => {
					document.parts.push(parts.create("capacitor", 20, 6, document.parts));
					select("C2");
					narrator.changed();
				}, "Added C2, capacitor, 1 µF, at 22, 6. Voltage 5 V, current 2.5 mA.");
				step("Several are selected", () => select("R1", "S1"), "2 selected: R1 and S1.");
				step("Nothing is", () => select(), "Nothing is selected.");
				step("Nothing still", () => select(), '');
				step("A switch", () => {
					toggle.values.closed = true;
					narrator.switched(toggle);
				}, "S1 closed.");
				step("It was no edit", () => narrator.changed(), '');
				step("A button, pressed and let go in a moment", () => {
					button.values.closed = true;
					narrator.switched(button);
					button.values.closed = false;
					narrator.switched(button);
				}, "S2 pressed, then not pressed.");
				const error = { kind: "error", title: "No ground", lines: ["Put a ground on it.", "More."], names: [] };
				step("An error", () => {
					state.items = [error, state.items[0]];
					narrator.status(state.items);
				}, "! No ground: Put a ground on it.");
				step("The same error still", () => narrator.status(state.items), '');
				step("The error is gone", () => {
					state.items = [state.items[1]];
					narrator.status(state.items);
				}, "No error any more.");
				step("An error whose text does not say of what, and one that does", () => {
					state.items = [{ kind: "error", title: "Not simulated", lines: ["It is shorted."], names: ["V1"] }, { kind: "warning", title: "Warning", lines: ["The current in R1 is past its rating."], names: ["R1"] }];
					narrator.status(state.items);
				}, "! Not simulated, V1: It is shorted. Warning: The current in R1 is past its rating.");
				step("Five new ones", () => {
					state.items = [];
					for (const name of ["one", "two", "three", "four", "five"]) state.items.push({ kind: "damage", title: "Damage", lines: [() => name + " is too hot."], names: [name] });
					narrator.status(state.items);
				}, "! Damage: one is too hot. Damage: two is too hot. Damage: three is too hot. And 2 more in the status list. No error any more.");
				step("Three that say the same of other parts, and one that does not", () => {
					state.items = [];
					for (const name of ["Q1", "Q2", "Q3"]) state.items.push({ kind: "error", title: "Not simulated", lines: ["No path to ground. Nets: " + name + ".1"], names: [name] });
					state.items.push({ kind: "warning", title: "Warning", lines: ["R1 has no end."], names: ["R1"] });
					narrator.status(state.items);
				}, "! Not simulated, Q1: No path to ground. Nets: Q1.1 Warning: R1 has no end. And 2 more in the status list.");
				step("Two that explain themselves: the first does, the other by its first sentence", () => {
					state.items = [{ kind: "error", title: "Not simulated", lines: ["V1 is shorted. Take the wire out."], names: ["V1"] }, { kind: "warning", title: "Warning", lines: ["R1 gets too hot. Take a larger one."], names: ["R1"] }];
					narrator.status(state.items);
				}, "! Not simulated: V1 is shorted. Take the wire out. Warning: R1 gets too hot.");
				step("A plain note is left for Shift + L", () => {
					state.items = [{ kind: "notice", title: "Note", lines: ["R1 has an open end."], names: [] }];
					narrator.status(state.items);
				}, "No error any more.");
				state.running = true;
				step("Run", () => narrator.ran("run"), "Running, 1 ms per second.");
				step("Pause, then reset at once", () => {
					narrator.ran("pause");
					narrator.ran("reset");
				}, "Back at t = 5 ms.");
				state.running = false;
				step("The wire tool, with its keys", () => narrator.tool("wire"), "Wire. Enter begins a wire at the cursor, adds a corner, and ends the wire on an end of a part or on another wire. Full stop and comma go from end to end.");
				step("The wire tool again", () => narrator.tool("wire"), "Wire.");
				step("Placing", () => narrator.tool("place"), "Placing a resistor, 1 kΩ. The arrows move its outline, R turns it, Enter places it, and Escape ends placing.");
				step("A text is typed", () => {
					state.typing = true;
					document.notes.push({ id: "N1", x: 0, y: 20, text: 'a' });
					narrator.changed();
				}, '');
				state.typing = false;
				step("The cursor on a net", () => narrator.at("R1 end 1, at 0, 0", [0, 0]), "R1 end 1, at 0, 0. net 0,0.");
				step("Beside everything", () => narrator.at("nothing, at 9, 9", null), "nothing, at 9, 9.");
				step('L', () => {
					state.selection = ["R1"];
					narrator.tell_selection();
				}, "R1, resistor, 1 kΩ. Voltage 5 V, current 2.5 mA. It is here.");
				state.rows = [];
				for (let pin = 1; pin <= 40; pin++) state.rows.push({ label: pin + " A", text: "0, 0.00 V, -314 µA" });
				state.rows.push({ label: "Nets", text: "node 1, ".repeat(40) + "node 2", more: true });
				narrator.tell_selection();
				const long = speech.aloud(said());
				checks.push(check("L on a chip with 40 pins, in characters", long.length > 500 && long.length < 950, long.length, "500 to 950"), same("It says what it leaves out", /\. (\d+) more readings are in its panel\. It is here\.$/.test(long), true));
				state.warnings = ["Too hot. " + "It has to be cooled. ".repeat(20), "Too fast. Slow it down.", "Too loud. Turn it down."];
				state.rows = [{ label: "Voltage", text: "5 V" }];
				step("L with warnings that go on and on", () => narrator.tell_selection(), "R1, resistor, 1 kΩ. Voltage 5 V. Too hot. Too fast. Too loud. It is here.");
				state.warnings = [];
				step("Shift + L", () => narrator.tell_circuit(), "My circuit. Schematic: 5 parts and 1 note. t = 5 ms, paused. Note: R1 has an open end.");
				step("The other view", () => {
					Object.assign(state, { both: true, breadboard: true });
					narrator.view();
				}, "Both views show, this one is in use. Breadboard: 5 parts beside it and 1 note.".replace(" and 1 note", ''));
				state.focused = true;
				step("The other view, with the focus on its board", () => narrator.view(), "Both views show, the breadboard is in use.");
				state.both = false;
				step("It alone", () => narrator.view(), "Breadboard.");
				state.both = true;
				step("Another circuit opens", () => narrator.opened(), "My circuit. Both views show, this one is in use. Breadboard: 5 parts beside it.");
				blocks.bind([]);
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
