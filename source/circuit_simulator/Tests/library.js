/*
	circuit_simulator: tests of the part library (Library.js, roadmap step 2.1), run by run.js in Node.

	Every part type must be found by its name, by its value and by each of its search words, and must carry a category,
	a one-line summary and its model's source. The picker's search must read the values it is given, refuse the ones a part cannot
	take, and never guess one it cannot read. A name on the board must find that part, and a replacement must keep a
	part's pins, and so its wires, where they were. A part's details, shown before it is placed (roadmap step 2.8), must
	take every number from its definition, never typed a second time. Breadboards (roadmap step 5.1) are found among the parts.
	Blocks of the circuit that have one name are told apart by their places in it.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }, so run.js prints
	them alike.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const parts = lookup("Parts");
	const library = lookup("Library");
	const circuit = lookup("Circuit");
	const units = lookup("Units");
	const models = lookup("Models");
	const physics = lookup("Physics");
	// Every type the library lists: the parts, then the tool's own blocks (roadmap step 6.2).
	const every = parts.order.concat(lookup("Blocks").listed());
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
	const same = (label, value, expected) => check(label, value === expected, String(value), String(expected));
	// Where a type is among a query's results: its place, from 1, or 0 when it is missing.
	const place = (query, type, board = []) => library.search(query, board).results.findIndex((result) => result.kind === "part" && result.type === type) + 1;
	const found = (label, query, type) => {
		const at = place(query, type);
		return check(label + ": “" + query + '”', at > 0, at > 0 ? "found, " + ordinal(at) : "missing", "found");
	};
	const first = (label, query, type) => {
		const at = place(query, type);
		return check(label + ": “" + query + '”', at === 1, at > 0 ? "found, " + ordinal(at) : "missing", "found, 1st");
	};
	// The first result of a query, as text: its type or name and the values it sets.
	const top = (query, board = []) => {
		const result = library.search(query, board).results[0];
		if (!result) return "nothing";
		if (result.kind === "board") return "the board's " + result.id;
		return result.type + (Object.keys(result.values).length ? ' ' + JSON.stringify(result.values) : '') + (result.problem ? ", refused: " + result.problem : '');
	};
	const gives = (label, query, expected, board = []) => {
		const value = top(query, board);
		return check(label + ": “" + query + '”', value === expected, value, expected);
	};
	return [
		{
			id: "library_parts",
			group: "Library",
			title: "Every part is in the library",
			about: "Every part type, and every block of the tool's own, has a category of Parts.categories, search words, a one-line summary, its model's source, and quick fields among its value fields. The library's categories list every type once.",
			run: () => {
				const checks = [];
				const categories = new Set(parts.categories.map((category) => category.key));
				for (const type of every) {
					const definition = parts.types[type];
					const missing = [];
					if (!categories.has(definition.category)) missing.push("category");
					if (typeof definition.words !== "string" || !definition.words.trim()) missing.push("search words");
					if (typeof definition.summary !== "string" || !definition.summary.trim() || definition.summary.includes('\n')) missing.push("summary");
					if (typeof parts.source(type) !== "string" || !parts.source(type).trim()) missing.push("source");
					const keys = definition.values.map((field) => field.key);
					if (!library.quick_fields(type).every((key) => keys.includes(key))) missing.push("quick fields");
					checks.push(check(definition.label, missing.length === 0, missing.length ? "no " + missing.join(", ") : "complete", "complete"));
				}
				const listed = library.categories().flatMap((category) => category.types);
				let once = listed.length === every.length;
				for (const type of every) once = once && listed.includes(type);
				checks.push(check("Categories", once, once ? "every type once" : listed.join(", "), "every type once"));
				return checks;
			}
		},
		{
			id: "library_names",
			group: "Library",
			title: "Found by name",
			about: "Each part's name, as the library shows it, lists that part first.",
			run: () => {
				const checks = [];
				for (const type of every) checks.push(first(parts.types[type].label, parts.types[type].label, type));
				return checks;
			}
		},
		{
			id: "library_words",
			group: "Library",
			title: "Found by every search word",
			about: "Each of a part's search words lists it, and so do the part number and the maker of a vendor part.",
			run: () => {
				const checks = [];
				for (const type of every) {
					const definition = parts.types[type];
					const words = definition.words.split(/\s+/).filter(Boolean);
					if (definition.model) words.push(definition.model);
					const missing = words.filter((word) => place(word, type) === 0);
					checks.push(check(definition.label + " (" + words.length + " words)", missing.length === 0, missing.length ? "missing for " + missing.join(", ") : "every word", "every word"));
				}
				checks.push(found("Vendor", "würth", "led_red"), found("Vendor", "nexperia", "diode_1n4148"), found("Part number inside", "4148", "diode_1n4148"), first("Short name", "cap", "capacitor"), first("Short name", "gnd", "ground"), first("A part before the blocks that have the word too", "nand", "logic_nand"));
				return checks;
			}
		},
		{
			id: "library_numbers",
			group: "Library",
			title: "A chip comes first by its number",
			about: "Each chip by its name and by that without the letter of its revision, as the 74LS161A by 74LS161; and by its number without its family, as 74161, the first one that has it. What only has the number among its search words comes after it: a block that holds the chip, or a single gate of its kind.",
			run: () => {
				const checks = [];
				const blocks = lookup("Blocks");
				const wrong = [];
				let asked = 0;
				let chips = 0;
				const ask = (query, name) => {
					asked++;
					const [result] = library.search(query).results;
					const label = result && result.kind === "part" ? parts.types[result.type].label : "nothing";
					if (label !== name) wrong.push("“" + query + "”: " + label);
					return label;
				};
				// For each number the first chip that has it, in the library's order.
				const numbers = new Map();
				for (const type of blocks.library_types()) {
					const { name, package: held } = blocks.library(type);
					if (!held) continue;
					chips++;
					const short = name.endsWith('A') ? name.slice(0, -1) : name;
					for (const query of [name, short]) ask(query, name);
					const number = "74" + short.slice(short.search(/\d+$/));
					if (name.startsWith("74") && !numbers.has(number)) numbers.set(number, name);
				}
				for (const [number, name] of numbers) ask(number, name);
				checks.push(check(chips + " chips, " + asked + " searches", !wrong.length, wrong.slice(0, 5).join(", ") || "each chip first", "each chip first"));
				for (const [query, name] of [["74LS161", "74LS161A"], ["74161", "74LS161A"], ["74ls161 counter", "74LS161A"], ["74ls173 register", "74LS173A"], ["7400", "74LS00"], ["74189", "74F189"], ["74595", "74HC595"]]) checks.push(same("“" + query + '”', ask(query, name), name));
				checks.push(found("A block that holds it", "74LS161", "library:computer_counter"), found("A single gate of its kind", "7400", "logic_nand"));
				return checks;
			}
		},
		{
			id: "library_values",
			group: "Library",
			title: "Found by value",
			about: "A part's value lists it: its main value with its unit, as its caption shows it (1 kΩ, 1 µF, 5 V), or for a vendor part its caption (1N4148, Red LED 5 mm). Parts with no value (ground, switches) are found by name and search word.",
			run: () => {
				const checks = [];
				for (const type of parts.order) {
					const definition = parts.types[type];
					const quick = library.quick_fields(type);
					if (definition.model) {
						checks.push(found(definition.label, parts.caption(parts.create(type, 0, 0, [])), type));
						continue;
					}
					if (!quick.length) continue;
					const field = definition.values.find((item) => item.key === quick[0]);
					checks.push(found(definition.label, units.format(field.initial, field.unit), type));
				}
				return checks;
			}
		},
		{
			id: "library_quick_add",
			group: "Library",
			title: "The picker's search reads values",
			about: "Values set the part's quick fields, as the value fields read them, the RKM code of IEC 60062 included (roadmap step 2.5); a value a part cannot take is refused with the reason; a word that is no value gets a note saying why, never a guess; a value alone does not list parts it is out of range for.",
			run: () => {
				const note = (query) => library.search(query).notes.join(' ');
				const noted = (query) => {
					const passed = note(query).includes('“' + query.split(' ').pop() + '”') && library.search(query).results.length === 0;
					return check("Note: “" + query + '”', passed, passed ? "a note, nothing listed" : note(query) || "no note", "a note, nothing listed");
				};
				const values = (query, type) => {
					const result = library.search(query).results.find((item) => item.type === type);
					return result ? result.values : null;
				};
				const same = (label, actual, expected) => check(label, JSON.stringify(actual) === JSON.stringify(expected), JSON.stringify(actual), JSON.stringify(expected));
				return [
					gives("Prefix and value", "r 4.7k", "resistor {\"resistance\":4700}"),
					gives("Apart, with the unit", "R 4.7 kΩ", "resistor {\"resistance\":4700}"),
					same("As a value field reads it: “c 100 nF”", values("c 100 nF", "capacitor"), { capacitance: units.parse("100n", "farad") }),
					same("By unit, in any order: “sine 1kHz 2V”", values("sine 1kHz 2V", "sine_voltage"), { frequency: 1000, amplitude: 2 }),
					same("Second field: “r 4.7k 0.5W”", values("r 4.7k 0.5W", "resistor"), { rating: 0.5, resistance: 4700 }),
					gives("Main value of a pulse", "pulse 5", "pulse_voltage {\"high\":5}"),
					gives("By name", "led red", "led_red"),
					gives("Out of range", "c 100", "capacitor {\"capacitance\":100}, refused: Capacitance must be from " + units.format(1e-15, "farad") + " to " + units.format(10, "farad") + '.'),
					gives("Refused together", "pulse 0.1ms", "pulse_voltage {\"period\":0.0001}, refused: Rise time, high time and fall time must fit in one period."),
					gives("A value alone", "4.7k", "resistor {\"resistance\":4700}"),
					check("A value alone: “4.7k” lists no capacitor", place("4.7k", "capacitor") === 0, place("4.7k", "capacitor") ? "listed" : "not listed", "not listed"),
					check("A word that is neither: “r 4.7k ohmz”", library.search("r 4.7k ohmz").results.length === 0, library.search("r 4.7k ohmz").results.length + " results", "0 results"),
					gives("The RKM code", "r 4k7", "resistor {\"resistance\":4700}"),
					gives("The RKM code, R for ohms", "r 47R", "resistor {\"resistance\":47}"),
					same("The RKM code: “c 4n7”", values("c 4n7", "capacitor"), { capacitance: 4.7e-9 }),
					gives("Out of range, with the reason a letter gives", "c 4M7", "capacitor {\"capacitance\":4700000}, refused: Capacitance must be from " + units.format(1e-15, "farad") + " to " + units.format(10, "farad") + ". M is mega (10⁶), as in SI; milli is m."),
					noted("r 4,7k"),
					noted("1meg"),
					check("Note: “1meg” says why", note("1meg").includes("SPICE's mega"), note("1meg"), "says meg is SPICE's mega")
				];
			}
		},
		{
			id: "library_board",
			group: "Library",
			title: "Found on the board",
			about: "A part's name on the board (its id, in any case) lists that part first; the beginning of names lists the parts it begins, in number order.",
			run: () => {
				const board = circuit.example("rc_line").parts;
				const names = (query) => library.search(query, board).results.filter((result) => result.kind === "board").map((result) => result.id).join(", ");
				return [
					gives("Name", "R250", "the board's R250", board),
					gives("Any case", "c12", "the board's C12", board),
					check("Beginning: “R49”", names("R49") === "R49, R490, R491, R492, R493, R494, R495, R496, R497", names("R49"), "R49, R490, R491, R492, R493, R494, R495, R496, R497"),
					check("Not a name: “R9999”", names("R9999") === '', names("R9999") || "none", "none")
				];
			}
		},
		{
			id: "library_replace",
			group: "Library",
			title: "Replace keeps the wires",
			about: "A part can be replaced by the types of its level with the same pins at the same places. The replacement keeps the place, the rotation, the flip and so every pin's grid point, keeps the id when the prefix is the same, and takes its own defaults; a net label or power symbol keeps the name it replaces. In the LED example, each replacement of R1 leaves every node as it was.",
			run: () => {
				const checks = [];
				const two = [];
				for (const type of parts.order)
					if (parts.offsets(parts.create(type, 0, 0, [])).length === 2 && parts.level(type) === parts.level("resistor")) two.push(type);
				const choices = library.replacements(library.sample("resistor"));
				checks.push(check("Resistor's choices", choices.length === two.length - 1 && !choices.includes("ground") && !choices.includes("resistor"), choices.length + " types", two.length - 1 + " types, not ground"));
				// The one-pin markers replace each other (roadmap step 2.4); a named one keeps its name.
				const markers = library.replacements(library.sample("ground")).join(", ");
				checks.push(check("Ground's choices", markers === "net_label, power, port", markers || "none", "net_label, power, port"));
				const rail = Object.assign(parts.create("power", 3, 2, []), { name: "+5V", rotation: 2 });
				const label = library.replacement(rail, "net_label", [rail]);
				const named = label.name === "+5V" && label.rotation === 2 && label.x === 3 && label.y === 2;
				checks.push(check("A power symbol to a net label: its name, place and rotation", named, label.name + ", rotation " + label.rotation + " at " + label.x + ',' + label.y, "+5V, rotation 2 at 3,2"));
				const fresh = library.replacement(parts.create("ground", 0, 0, []), "power", []);
				checks.push(check("Ground to a power symbol: the default name", fresh.name === "VCC", fresh.name, "VCC"));
				const document = circuit.example("led");
				const nodes = (doc) => {
					const compiled = circuit.compile(doc);
					return doc.parts.map((part) => parts.terminals(part).map(([x, y]) => compiled.node_of.get(circuit.key(x, y))).join(',')).join(' ');
				};
				const before = nodes(document);
				const resistor = document.parts.find((part) => part.type === "resistor");
				for (const type of choices) {
					const replaced = library.replacement(resistor, type, document.parts);
					const copy = structuredClone(document);
					copy.parts[document.parts.indexOf(resistor)] = replaced;
					const pins = JSON.stringify(parts.terminals(replaced)) === JSON.stringify(parts.terminals(resistor));
					const id_kept = parts.types[type].prefix === 'R' ? replaced.id === resistor.id : !document.parts.some((part) => part.id === replaced.id);
					const defaults = JSON.stringify(replaced.values) === JSON.stringify(parts.create(type, 0, 0, []).values);
					const ok = pins && id_kept && defaults && nodes(copy) === before;
					checks.push(check("R1 to " + parts.types[type].label, ok, ok ? replaced.id + ", same nodes" : [pins ? '' : "pins moved", id_kept ? '' : "id " + replaced.id, defaults ? '' : "values", nodes(copy) === before ? '' : "nodes changed"].filter(Boolean).join(", "), "same nodes"));
				}
				const source = document.parts.find((part) => part.type === "dc_voltage");
				const sine = library.replacement(source, "sine_voltage", document.parts);
				checks.push(check("Same prefix keeps the id", sine.id === source.id && sine.rotation === source.rotation, sine.id + ", rotation " + sine.rotation, source.id + ", rotation " + source.rotation));
				checks.push(check("Different pins", library.replacement(source, "ground", document.parts) === null, "refused", "refused"));
				const flipped = Object.assign(structuredClone(resistor), { rotation: 3, flip: true });
				const swapped = library.replacement(flipped, "capacitor", document.parts);
				const kept = swapped.flip === true && swapped.rotation === 3 && JSON.stringify(parts.terminals(swapped)) === JSON.stringify(parts.terminals(flipped));
				checks.push(check("A flipped part's replacement: flipped, its pins in place", kept, kept ? "flipped, same pins" : "rotation " + swapped.rotation + ", flip " + swapped.flip, "flipped, same pins"));
				return checks;
			}
		},
		{
			id: "library_in_circuit",
			group: "Library",
			title: "A block of the library that the circuit has already",
			about: "The picker lists the circuit's own one then and no longer the library's. Every search word of the library's still finds it, as the number 74245 a 74LS245 beside the 74HC245 and the 74HCT245. One that was given another name is found by that one. By each name, search word and category of the library's blocks, and by chips' numbers, it finds the same in a circuit that has all of them as in an empty one, in the same order; what is the circuit's own comes after it.",
			run: () => {
				const checks = [];
				const blocks = lookup("Blocks");
				blocks.aside(() => {
					let words = 0;
					const missed = [];
					for (const type of blocks.library_types()) {
						const project = circuit.empty();
						const own = blocks.import(project, type);
						blocks.bind(project.blocks);
						const { name, words: known } = blocks.library(type);
						for (const word of [name].concat(known.split(' '))) {
							words++;
							if (!place(word, own) || place(word, type)) missed.push(name + " by “" + word + '”');
						}
					}
					checks.push(check("The " + blocks.library_types().length + " of the library, by their names and " + (words - blocks.library_types().length) + " search words", !missed.length, missed.slice(0, 5).join(", ") || "found", "found"));
					const project = circuit.empty();
					const own = blocks.import(project, "library:74ls245");
					blocks.bind(project.blocks);
					const together = [];
					for (const { type } of library.search("74245").results)
						if (parts.types[type].block) together.push(parts.types[type].label);
					checks.push(same("“74245”, with a 74LS245 in the circuit", together.sort().join(", "), "74HC245, 74HCT245, 74LS245"));
					project.blocks[0].name = "Eight buffers";
					blocks.bind(project.blocks);
					checks.push(same("By “74245” and by “buffers”, once it is called Eight buffers", (place("74245", own) ? "found" : "not found") + ", " + (place("buffers", own) ? "found" : "not found"), "not found, found"));
					// What each word finds, in order.
					const asked = new Set(["74LS161", "74161", "74189", "7400"]);
					for (const type of blocks.library_types()) {
						const { name, words: known, category } = blocks.library(type);
						for (const word of [name, category].concat(known.split(' '))) asked.add(word);
					}
					const names = (word) => {
						const list = [];
						for (const { kind, type } of library.search(word).results) list.push(kind === "part" ? parts.types[type].label : type);
						return list;
					};
					const full = circuit.empty();
					blocks.bind(full.blocks);
					const empty = new Map();
					for (const word of asked) empty.set(word, names(word).join(", "));
					for (const type of blocks.library_types()) blocks.import(full, type);
					blocks.bind(full.blocks);
					const other = [];
					for (const [word, list] of empty)
						if (names(word).join(", ") !== list) other.push("“" + word + '”');
					checks.push(check("By " + asked.size + " words, with every one of them in the circuit", !other.length, other.slice(0, 5).join(", ") || "as in an empty one", "as in an empty one"));
					// One more counter, the circuit's own and its first block.
					full.blocks.unshift(Object.assign(structuredClone(blocks.find(full, "counter_bit")), { id: "own", name: "74LS90 counter" }));
					blocks.bind(full.blocks);
					const counters = [];
					for (const name of names("counter")) if (/counter$/i.test(name)) counters.push(name);
					checks.push(same("“counter”, with a 74LS90 counter of the circuit's own", counters.join(", "), "Counter, Program counter, 74LS90 counter"), first("That one by its number", "7490", "block:own"));
				});
				return checks;
			}
		},
		{
			id: "library_same_name",
			group: "Library",
			title: "Blocks of the circuit that have one name",
			about: "Once something was changed in one of two blocks that were the same, the picker has both under their name and says which is which by the instances that each one is, at any depth. Instances that are exactly the same are one entry, and in another's place such a one is not offered, but every other of the name is. A name that is there once needs nothing said, and of the tool's own blocks none has.",
			run: () => {
				const checks = [];
				const blocks = lookup("Blocks");
				blocks.aside(() => {
					const project = circuit.read(JSON.parse(JSON.stringify(circuit.example("blocks")))).document;
					const told = () => {
						const list = [];
						for (const [type, paths] of library.places(project)) list.push(parts.types[type].label + ' ' + (paths.join('=') || "nowhere"));
						return list.sort().join(", ");
					};
					// What can stand in an instance's place, by what each is.
					const offered = (id) => {
						const places = library.places(project);
						const list = [];
						for (const type of library.replacements(circuit.part(project, id))) list.push(places.has(type) ? places.get(type).join('=') : parts.types[type].label);
						return list.sort().join(", ");
					};
					checks.push(same("Three stages, one with another capacitor", told(), "Low-pass X1.X1=X2.X1, Low-pass X3.X1, Stage X1=X2, Stage X3"), same("In place of X1", offered("X1"), "X3"));
					blocks.own(project, "X2");
					checks.push(same("Before the edit of X2", told(), "Low-pass X1.X1=X2.X1, Low-pass X3.X1, Stage X1=X2, Stage X3"), same("In place of X2", offered("X2"), "X3"));
					circuit.part({ parts: blocks.parts_at(project, "X2") }, "U1").y += 2;
					checks.push(same("After it", told(), "Low-pass X1.X1=X2.X1, Low-pass X3.X1, Stage X1, Stage X2, Stage X3"), same("In place of X1 then", offered("X1"), "X2, X3"));
					const adder = blocks.import(project, "library:full_adder");
					blocks.bind(project.blocks);
					project.parts.push(parts.create(adder, 0, 60, project.parts));
					checks.push(same("With a full adder", told(), "Low-pass X1.X1=X2.X1, Low-pass X3.X1, Stage X1, Stage X2, Stage X3"));
					blocks.own(project, "X4");
					circuit.part({ parts: blocks.parts_at(project, "X4") }, "U1").x += 1;
					checks.push(same("Once that was changed", told(), "Full adder X4, Low-pass X1.X1=X2.X1, Low-pass X3.X1, Stage X1, Stage X2, Stage X3"));
					const left = [];
					for (const part of project.parts)
						if (part.id !== "X3") left.push(part);
					project.parts = left;
					checks.push(same("Without X3", told(), "Full adder X4, Low-pass X1.X1=X2.X1, Low-pass nowhere, Stage X1, Stage X2, Stage nowhere"));
				});
				return checks;
			}
		},
		{
			id: "library_breadboards",
			group: "Library",
			title: "Breadboards in the library, and Replace on one",
			about: "Breadboards are found by their names among the parts, and a number alone is a value, not a board. On a breadboard, a part that is replaced leaves its place to the new one exactly when each of the new one's terminals then stands in the hole that the same terminal of the old one stood in, for every pair of types that replace each other; else the new part waits in the tray, as its pins would join other strips.",
			run: () => {
				const checks = [];
				const breadboard = lookup("Breadboard");
				const packages = lookup("Packages");
				const found = (query) => {
					const names = [];
					for (const result of library.search(query).results)
						if (result.kind === "breadboard") names.push(result.type);
					return names.join(' ') || "none";
				};
				for (const [query, expected] of [["breadboard", "bb830 prt_12615 bb400 bb300 bb170"], ["breadb", "bb830 prt_12615 bb400 bb300 bb170"], ["bb830", "bb830"], ["breadboard 400", "bb400"], ["half breadboard", "bb400"], ["mini", "bb170"], ["split rails", "prt_12615"], ["400", "none"], ["resistor", "none"]]) checks.push(same("Search “" + query + '”', found(query), expected));
				// Where each terminal of a part stands, as "terminal: hole" for the pins that have one.
				const board = { boards: [{ id: "BB1", type: "bb830", x: 0, y: 0, rotation: 0 }] };
				const standing = (part) => {
					const entry = packages.of(part);
					const { tips } = breadboard.spot(part);
					const words = [];
					for (let lead = 0; lead < entry.leads.length; lead++)
						if (entry.leads[lead] !== null) words.push(entry.leads[lead] + ": " + tips[lead].join());
					return words.sort().join("; ");
				};
				let pairs = 0;
				let kept = 0;
				const wrong = [];
				for (const type of parts.order) {
					const part = parts.create(type, 0, 0, []);
					const entry = packages.of(part);
					if (entry.mount === "rigid") part.place = { x: 20, y: 11, rotation: 0 };
					else {
						const leads = [];
						for (let lead = 0; lead < entry.leads.length; lead++) leads.push([20 + 4 * lead, 11]);
						part.place = entry.mount === "box" ? { x: 0, y: -30, leads: leads } : { leads: leads };
					}
					for (const other of library.replacements(part)) {
						const replaced = library.replacement(part, other, [part]);
						pairs++;
						if (replaced.place) {
							kept++;
							if (standing(replaced) !== standing(part)) wrong.push(type + " to " + other + " joins other strips");
						}
						else if (packages.types[other].mount === entry.mount && standing(Object.assign({}, replaced, { place: part.place })) === standing(part)) wrong.push(type + " to " + other + " could have stayed");
					}
				}
				checks.push(same("Replacements that stay where they should, of " + pairs + " (" + kept + " keep their holes)", wrong.slice(0, 5).join("; ") || "all", "all"));
				const placed = Object.assign(parts.create("resistor", 0, 0, []), { place: { leads: [[3, 11], [7, 11]] } });
				const led = library.replacement(placed, "led_red", [placed]);
				led.place.leads[0][0] = 4;
				checks.push(same("The new part's place is its own", placed.place.leads[0][0], 3), same("and in the board's holes", breadboard.hole_at(board, 7, 11).name, "e8"));
				return checks;
			}
		},
		{
			id: "library_details",
			group: "Library",
			title: "A part's details come from its definition",
			about: "Every number in a part's details (Library.details, roadmap step 2.8) is one of its definition's: Parts.js, its model card in Models.js with the SPICE defaults it leaves to them (roadmap step 3.4: EG, XTI and TCV), the levels, or SPICE's nominal temperature in Physics.js. Every text with a digit in it is one of the definition's texts. And with every number of those changed, the details show the changed numbers and none of the old: so no number is typed a second time, not even one equal to the definition's. What a part's heat is told by, how far a watt warms its chip and how fast, is worked out here once more from its card and the curve of its package. Values a search sets come through as they are, and every category with parts has an icon from its own parts.",
			run: () => {
				const checks = [];
				// Every number and every text in a value, depth first, functions left out.
				const collect = (value, numbers, texts) => {
					if (typeof value === "number") numbers.add(value);
					else if (typeof value === "string") texts.add(value);
					else if (Array.isArray(value)) for (const item of value) collect(item, numbers, texts);
					else if (value && typeof value === "object") for (const item of Object.values(value)) collect(item, numbers, texts);
				};
				// A copy with every number changed, functions kept: x becomes 1.5 x + 0.125, which no number of the tool is twice over.
				const changed = (value) => {
					if (typeof value === "number") return value * 1.5 + 0.125;
					if (Array.isArray(value)) return value.map(changed);
					if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, typeof item === "function" ? item : changed(item)]));
					return value;
				};
				// The numbers and texts a details shows: a named type's name is the board's next free name, not a number of the part.
				const shown = (details) => {
					const numbers = new Set();
					const texts = new Set();
					collect(Object.assign({}, details, { name: null }), numbers, texts);
					return { numbers: numbers, texts: texts };
				};
				// What a card's thermal has the details work out: how many kelvins a watt warms the chip by in the end, after how long it is half of that and nine tenths, to two digits, when its first curve begins, the words that name where all of it is from, and what is an estimate.
				const heat = ({ thermal }) => {
					const stages = [];
					const estimates = [];
					let words = thermal.source;
					let whole = 0;
					for (const { resistance, body } of thermal.paths) {
						const { name, source, off, stages: curve, estimate } = models.heating[body];
						if (estimate) estimates.push(estimate);
						for (const [share, time] of curve) stages.push([resistance * share, time]);
						words += ". How fast, " + name + ": " + source + (off ? ", within " + units.format(100 * off, "percent", 2) : '');
						whole += resistance;
					}
					// The time at which a power that began at once has warmed the chip that much, on a logarithmic scale.
					const reached = (share) => {
						let [early, late] = [-30, 30];
						for (let round = 0; round < 60; round++) {
							const middle = (early + late) / 2;
							let [risen, all] = [0, 0];
							for (const [resistance, time] of stages) {
								risen += resistance * (1 - Math.exp(-Math.exp(middle) / time));
								all += resistance;
							}
							if (risen < share * all) early = middle;
							else late = middle;
						}
						return Number(Math.exp(late).toPrecision(2));
					};
					const { seconds } = models.heating[thermal.paths[0].body];
					return { numbers: [whole, reached(0.5), reached(0.9)].concat(seconds ? [seconds[0]] : []), texts: [words].concat(estimates) };
				};
				for (const type of parts.order) {
					const definition = parts.types[type];
					const numbers = new Set([physics.spice_temperature]);
					const texts = new Set([type]);
					collect(definition, numbers, texts);
					// What holds while a text is empty is read from the definition's own texts (roadmap step 9.1: the parameters that a netlist gives itself).
					for (const field of definition.values || []) {
						const held = field.empty ? field.empty(library.values(type, {})) : '';
						for (const { initial } of definition.values)
							if (held && typeof initial === "string" && initial.includes(held)) texts.add(held);
					}
					if (definition.model) collect([models.card(definition.model), models.diode_defaults], numbers, texts);
					collect(parts.levels, numbers, texts);
					collect(parts.ratings, numbers, texts);
					collect(parts.categories, numbers, texts);
					const warm = Boolean(definition.model && models.card(definition.model).thermal);
					const own = new Set(numbers);
					if (warm) {
						const worked_out = heat(models.card(definition.model));
						for (const number of worked_out.numbers) own.add(number);
						for (const text of worked_out.texts) texts.add(text);
					}
					const now = shown(library.details(type));
					const typed = Array.from(now.numbers).filter((number) => !own.has(number)).map(String).concat(Array.from(now.texts).filter((text) => /\d/.test(text) && !texts.has(text)));
					// The same with every number of the definition, its model card, the levels and the temperature changed.
					const kept = { definition: definition, cards: definition.model ? models.groups().find((cards) => Object.hasOwn(cards, definition.model)) : null, entry: definition.model ? models.card(definition.model) : null, defaults: models.diode_defaults, heating: models.heating, levels: parts.levels, temperature: physics.spice_temperature };
					let stayed = [];
					try {
						parts.types[type] = changed(definition);
						if (kept.entry) kept.cards[definition.model] = changed(kept.entry);
						models.diode_defaults = changed(kept.defaults);
						models.heating = changed(kept.heating);
						parts.levels = changed(kept.levels);
						physics.spice_temperature = changed(kept.temperature);
						const moved = new Set(Array.from(numbers, changed));
						if (warm)
							for (const number of heat(models.card(definition.model)).numbers) moved.add(number);
						stayed = Array.from(shown(library.details(type)).numbers).filter((number) => !moved.has(number));
					}
					finally {
						parts.types[type] = kept.definition;
						if (kept.entry) kept.cards[definition.model] = kept.entry;
						models.diode_defaults = kept.defaults;
						models.heating = kept.heating;
						parts.levels = kept.levels;
						physics.spice_temperature = kept.temperature;
					}
					const problems = typed.map((item) => "typed: " + item).concat(stayed.map((number) => "did not follow: " + number));
					checks.push(check(definition.label, problems.length === 0, problems.length ? problems.join(" | ").slice(0, 160) : now.numbers.size + " numbers, all its own", "all its own"));
				}
				// The tool's own blocks, before the circuit has one of them: the level that an instance starts at.
				const blocks = lookup("Blocks");
				const analog = lookup("Gates").types().concat(["library:cmos_full_adder", "library:cmos_d_latch", "library:cmos_d_flipflop", "library:sram_cell", "library:clock_module"]);
				const starts = [];
				blocks.aside(() => {
					blocks.bind([]);
					for (const type of blocks.library_types()) {
						const { level } = library.details(type);
						const wanted = blocks.library(type).package ? 4 : analog.includes(type) ? 1 : 3;
						if (!level || level.number !== wanted) starts.push(parts.types[type].label + ": " + (level ? "level " + level.number : "none") + ", not " + wanted);
					}
				});
				checks.push(check("The level of each of the tool's blocks", !starts.length, starts.join("; ") || "analog 1, gates 3, chips 4", "analog 1, gates 3, chips 4"));
				const given = library.details("resistor", { resistance: 4700 });
				checks.push(check("Values a search sets", given.values[0].value === 4700 && given.ratings[0].value === parts.types.resistor.values[1].initial, units.format(given.values[0].value, "ohm") + ", " + units.format(given.ratings[0].value, "watt"), "4.7 kΩ, 250 mW"));
				const led = library.details("led_red");
				checks.push(check("A vendor part's ratings are its datasheet's", led.ratings.length === 4 && led.ratings[0].value === models.diodes["151053RS03000"].ratings.forward_current && led.ratings[1].condition === models.diodes["151053RS03000"].ratings.peak_condition, led.ratings.map((rating) => units.format(rating.value, rating.unit)).join(", "), "30 mA, 100 mA, 5 V, 78 mW"));
				const used = new Set();
				for (const { key } of library.categories()) used.add(key);
				const icons = new Set();
				const without = [];
				for (const { key, label, icon } of parts.categories) {
					if (!used.has(key)) continue;
					if (!parts.types[icon] || icons.has(icon)) without.push(label);
					icons.add(icon);
				}
				checks.push(check("Every category with parts has an icon of its own", !without.length, without.join(", ") || "all", "all"));
				return checks;
			}
		},
		{
			id: "library_recent",
			group: "Library",
			title: "Recent parts",
			about: "The newest first, without repeats, at most six, and types this version does not know are dropped (a list stored by a later version). An empty query lists them before the rest.",
			run: () => {
				const list = library.recent(["capacitor", "resistor", "future_part", 7, "capacitor"], "resistor");
				const full = library.recent(parts.order, "led_red");
				const listed = library.search('', [], ["led_red", "resistor"]).results.map((result) => result.type);
				return [
					check("Newest first, no repeats", list.join() === "resistor,capacitor", list.join(", "), "resistor, capacitor"),
					check("At most six", full.length === 6 && full[0] === "led_red", full.length + ", " + full[0] + " first", "6, led_red first"),
					check("Not a list", library.recent("resistor").length === 0, String(library.recent("resistor").length), '0'),
					check("Empty query", listed.slice(0, 3).join() === "led_red,resistor,ground" && listed.length === every.length, listed.slice(0, 3).join(", ") + " … (" + listed.length + ')', "led_red, resistor, ground … (" + every.length + ')')
				];
			}
		}
	];
}

function ordinal(number) {
	return number + (number === 1 ? "st" : number === 2 ? "nd" : number === 3 ? "rd" : "th");
}

module.exports = { tests: tests };
