/*
	circuit_simulator: tests of the part library (Library.js, roadmap step 2.1), run by run.js in Node.

	Every part type must be found by its name, by its value and by each of its search words, and must carry a category,
	a one-line summary and its model's source. Quick add must read the values it is given, refuse the ones a part cannot
	take, and never guess one it cannot read. A name on the board must find that part, and a replacement must keep a
	part's pins, and so its wires, where they were.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }, so run.js prints
	them alike.
*/

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const parts = lookup("Parts");
	const library = lookup("Library");
	const circuit = lookup("Circuit");
	const units = lookup("Units");
	const check = (label, passed, value, limit) => ({ label: label, value: value, limit: limit, unit: "none", passed: passed });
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
			about: "Every part type has a category of Parts.categories, search words, a one-line summary, its model's source, and quick fields among its value fields. The library's categories list every type once.",
			run: () => {
				const checks = [];
				const categories = new Set(parts.categories.map((category) => category.key));
				for (const type of parts.order) {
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
				const once = listed.length === parts.order.length && parts.order.every((type) => listed.includes(type));
				checks.push(check("Categories", once, once ? "every type once" : listed.join(", "), "every type once"));
				return checks;
			}
		},
		{
			id: "library_names",
			group: "Library",
			title: "Found by name",
			about: "Each part's name, as the library shows it, lists that part first.",
			run: () => parts.order.map((type) => first(parts.types[type].label, parts.types[type].label, type))
		},
		{
			id: "library_words",
			group: "Library",
			title: "Found by every search word",
			about: "Each of a part's search words lists it, and so do the part number and the maker of a vendor part.",
			run: () => {
				const checks = [];
				for (const type of parts.order) {
					const definition = parts.types[type];
					const words = definition.words.split(/\s+/).filter(Boolean);
					if (definition.model) words.push(definition.model);
					const missing = words.filter((word) => place(word, type) === 0);
					checks.push(check(definition.label + " (" + words.length + " words)", missing.length === 0, missing.length ? "missing for " + missing.join(", ") : "every word", "every word"));
				}
				checks.push(found("Vendor", "würth", "led_red"), found("Vendor", "nexperia", "diode_1n4148"), found("Part number inside", "4148", "diode_1n4148"), first("Short name", "cap", "capacitor"), first("Short name", "gnd", "ground"));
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
			title: "Quick add reads values",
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
			about: "A part can be replaced by the types with the same pins at the same places. The replacement keeps the place, the rotation, the flip and so every pin's grid point, keeps the id when the prefix is the same, and takes its own defaults; a net label or power symbol keeps the name it replaces. In the LED example, each replacement of R1 leaves every node as it was.",
			run: () => {
				const checks = [];
				const two = parts.order.filter((type) => parts.types[type].terminals.length === 2);
				const choices = library.replacements("resistor");
				checks.push(check("Resistor's choices", choices.length === two.length - 1 && !choices.includes("ground") && !choices.includes("resistor"), choices.length + " types", two.length - 1 + " types, not ground"));
				// The one-pin markers replace each other (roadmap step 2.4); a named one keeps its name.
				const markers = library.replacements("ground").join(", ");
				checks.push(check("Ground's choices", markers === "net_label, power", markers || "none", "net_label, power"));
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
					check("Empty query", listed.slice(0, 3).join() === "led_red,resistor,ground" && listed.length === parts.order.length, listed.slice(0, 3).join(", ") + " … (" + listed.length + ')', "led_red, resistor, ground … (" + parts.order.length + ')')
				];
			}
		}
	];
}

function ordinal(number) {
	return number + (number === 1 ? "st" : number === 2 ? "nd" : number === 3 ? "rd" : "th");
}

module.exports = { tests: tests };
