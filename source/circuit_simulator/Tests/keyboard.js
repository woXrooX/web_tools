/*
	circuit_simulator: tests of the keyboard on the boards and of the arrowheads that stand still (roadmap step 9.7; Keys.js, Stops.js, Arrows.js), run by run.js in Node.

	What a key means is tried with the events of keyboards in five languages, as the W3C's UI Events describe them: key, what is typed, and code, the place. The way through a circuit is gone from its first thing to its last, forward
	and back, on every example: each thing comes once, and every end of every part. That the page hears the keys, and what an edit by them does, was tried in a browser (protocol: MANUAL TESTS).
*/
const file_system = require("node:fs");
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const [arrows, blocks, breadboard, circuit, keys, parts, stops, wiring] = [lookup("Arrows"), lookup("Blocks"), lookup("Breadboard"), lookup("Circuit"), lookup("Keys"), lookup("Parts"), lookup("Stops"), lookup("Wiring")];
	const { check, same, near } = draw.tools(lookup);
	const event = (key, code, shift = false) => ({ key: key, code: code, shiftKey: shift });
	const opened = (id) => circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;

	/*
		Goes through stops from nowhere, one step after the other, until the first comes again: { keys: in the order gone, around: whether every one came once before the first came again }.
	*/
	const walked = (list, direction) => {
		const gone = [];
		let last = null;
		for (let count = 0; count < list.length; count++) {
			const stop = stops.step(list, last, last === null ? null : [0, 0], direction);
			gone.push(stop.key);
			last = stop.key;
		}
		const again = list.length ? stops.step(list, last, null, direction).key : null;
		return { keys: gone, around: new Set(gone).size === list.length && again === (list.length ? gone[0] : null) };
	};
	// Whether stops lie at whole grid points or holes.
	const whole = (list) => {
		for (const { at } of list)
			if (!Number.isInteger(at[0]) || !Number.isInteger(at[1])) return false;
		return true;
	};
	const names = (list) => {
		const found = [];
		for (const { key } of list) found.push(key);
		return found.join(' ');
	};

	return [
		{
			id: "keyboard_keys",
			group: "Keyboard",
			title: "What a key means",
			about: "Letters by what they type on a keyboard with Latin letters, wherever they are on it, and by their place on one of another alphabet: W is the wire tool on a Russian and on a Greek keyboard. Full stop and comma go on and back, wide with Shift, whatever Shift makes of them there.",
			run: () => {
				const checks = [];
				for (const [words, given, wanted] of [
					["US, w", event('w', "KeyW"), 'w'], ["US, W", event('W', "KeyW", true), 'w'], ["German, z, where a US keyboard has y", event('z', "KeyY"), 'z'], ["French, a, where a US keyboard has q", event('a', "KeyQ"), 'a'],
					["Russian, ц", event('ц', "KeyW"), 'w'], ["Russian, Ц", event('Ц', "KeyW", true), 'w'], ["Greek, ς", event('ς', "KeyW"), 'w'], ["German, ö, a letter of its own", event('ö', "Semicolon"), 'ö'],
					["Escape", event("Escape", "Escape"), "escape"], ["F6", event("F6", "F6"), "f6"], ["A key without a place", event('w', undefined), 'w'], ["Russian, without a place", event('ц', ''), 'ц']
				]) checks.push(same(words, keys.of(given), wanted));
				for (const [words, given, wanted] of [
					["US, .", event('.', "Period"), "1 false"], ["US, ,", event(',', "Comma"), "-1 false"], ["US, >", event('>', "Period", true), "1 true"], ["US, <", event('<', "Comma", true), "-1 true"],
					["German, :", event(':', "Period", true), "1 true"], ["German, ;", event(';', "Comma", true), "-1 true"], ["French, ; where a US keyboard has ,", event(';', "Comma"), "-1 true"],
					["Russian, ю", event('ю', "Period"), "1 false"], ["Russian, б", event('б', "Comma"), "-1 false"], ["Russian, Ю", event('Ю', "Period", true), "1 true"], ["Russian, Б", event('Б', "Comma", true), "-1 true"],
					['a', event('a', "KeyA"), "none"], ["Russian, ф", event('ф', "KeyA"), "none"], ["A slash", event('/', "Slash"), "none"]
				]) {
					const step = keys.walk(given);
					checks.push(same(words, step ? step.direction + ' ' + step.wide : "none", wanted));
				}
				for (const [key, wanted] of [["arrowleft", "-1,0"], ["arrowright", "1,0"], ["arrowup", "0,-1"], ["arrowdown", "0,1"], ['w', "null"]]) checks.push(same(key, String(keys.arrow(key)), wanted));
				for (const [key, wanted] of [['+', 1], ['=', 1], ['-', -1], ['\u2212', -1], ['0', 0]]) checks.push(same("Zoom, " + key, keys.zoom(key), wanted));
				const kept = keys.anywhere;
				for (const [anywhere, key, on_board, wanted] of [[true, 'w', false, true], [true, 'w', true, true], [false, 'w', false, false], [false, 'w', true, true], [false, ' ', false, false], [false, "escape", false, true], [false, "f6", false, true]]) {
					keys.anywhere = anywhere;
					checks.push(same((anywhere ? "Single keys anywhere" : "Single keys on a board alone") + ", “" + key + (on_board ? "” on a board" : "” elsewhere"), keys.allowed(key, on_board), wanted));
				}
				keys.anywhere = kept;
				return checks;
			}
		},
		{
			id: "keyboard_sheet",
			group: "Keyboard",
			title: "The keys and gestures sheet",
			about: "Every key that the boards take is in the sheet that ? opens: the keys are read from Editor.js, which hears them for both views, and looked up among those the page shows.",
			run: () => {
				const read = (...place) => file_system.readFileSync(path.join(__dirname, "..", ...place), "utf8");
				const editor = read("JavaScript", "Editor.js");
				const handler = editor.slice(editor.indexOf("	static #key_down(event) {"), editor.indexOf("	static #key_up(event) {"));
				const page = read("index.html");
				const sheet = page.slice(page.indexOf(`<dialog id="shortcuts_dialog"`), page.indexOf(`<dialog id="format_dialog"`));
				const shown = new Set();
				for (const [, key] of sheet.matchAll(/<kbd>([^<]+)<\/kbd>/g)) shown.add(key);
				const taken = new Set(['.', ',', '←', '↑', '→', '↓', '+', '−', "Tab", "Shift", "Ctrl"]);
				const spoken = { escape: "Esc", ' ': "Space", delete: "Delete", backspace: "Backspace", enter: "Enter", f6: "F6" };
				for (const [, key] of handler.matchAll(/key === ['"]([^'"]+)['"]/g)) taken.add(spoken[key] || key.toUpperCase());
				for (const [, key] of /const tools = \{([^}]*)\}/.exec(handler)[1].matchAll(/(\w): "/g)) taken.add(key.toUpperCase());
				const missing = [];
				for (const key of taken)
					if (!shown.has(key)) missing.push(key);
				return [check("Keys that the boards take", taken.size > 35, taken.size, "> 35"), same("Not in the sheet", missing.join(' ') || "none", "none")];
			}
		},
		{
			id: "keyboard_covered",
			group: "Keyboard",
			title: "While the footer covers the boards",
			about: "What runs the circuit, undoes, saves, copies or says something goes on, and what brings something onto the boards gives them their room back. A key that would change or move what nobody sees does nothing. Each key that Editor.js hears is in one of the two lists here, so a new one needs a choice.",
			run: () => {
				const editor = file_system.readFileSync(path.join(__dirname, "..", "JavaScript", "Editor.js"), "utf8");
				const all = editor.slice(editor.indexOf("	static #key_down(event) {"), editor.indexOf("	static #key_up(event) {"));
				const guard = all.indexOf("if (Footer.maximized && !Keys.covered(key, command)) {");
				const [handler, before] = [all.slice(guard), all.slice(0, Math.max(guard, 0))];
				const [alone, commands] = [new Set(['.', ',', '+', '-', "arrowleft", "arrowright", "arrowup", "arrowdown"]), new Set()];
				for (const line of handler.split('\n'))
					for (const [, key] of line.matchAll(/\bkey === ['"]([^'"]+)['"]/g)) (/\bcommand\b/.test(line) ? commands : alone).add(key);
				for (const [, key] of /const tools = \{([^}]*)\}/.exec(handler)[1].matchAll(/(\w): "/g)) alone.add(key);
				const checks = [check("Asked before any key does its work", guard > 0 && !/\bthis\.(undo|redo|delete_selection)\(|\bApp\./.test(before), guard > 0 ? "yes" : "not asked", "yes")];
				for (const [words, given, command, wanted] of [["Alone", alone, false, "  / ? b escape g h i j l m n p t u v w"], ["With Ctrl or ⌘", commands, true, "c s v y z"]]) {
					const [goes_on, stops_there] = [[], []];
					for (const key of given) (keys.covered(key, command) ? goes_on : stops_there).push(key);
					checks.push(same(words + ", does its work", goes_on.sort().join(' '), wanted));
					checks.push(same(words + ", does nothing", stops_there.sort().join(' '), command ? "a d x" : "+ , - . a arrowdown arrowleft arrowright arrowup backspace delete e enter f r"));
				}
				return checks;
			}
		},
		{
			id: "keyboard_order",
			group: "Keyboard",
			title: "From thing to thing",
			about: "In rows from the top, each from the left, as one reads. From where the cursor is, a step goes to the nearest thing first, and on from it when it is right there. Another part comes after all the ends of one, when that is asked for.",
			run: () => {
				const checks = [];
				// Two rows: R1, R2 at the top, the second a square lower, and R3 below; a note in between and a probe on R2's end.
				const document = draw.tools(lookup).board([["resistor", 20, 1], ["resistor", 0, 0], ["resistor", 6, 10]], [[[4, 0], [20, 0], [20, 1]], [[24, 1], [24, 10], [10, 10]]]);
				const [first, second, third] = document.parts;
				document.notes.push({ id: "N1", x: 0, y: 5, text: "between" });
				document.probes.push({ id: "P1", x: 4, y: 0 });
				const things = stops.drawn(document);
				checks.push(same("In reading order", names(things), [second.id, "P1", first.id, "N1", third.id].join(' ')));
				checks.push(same("The wires, each at its middle", names(stops.drawn(document, true)), "W1 W2"), same("On the wire", stops.drawn(document, true)[0].at.join(), "13,0"));
				const ends = stops.drawn_ends(document);
				checks.push(same("Every end, part by part", names(ends), [second.id + ":0", second.id + ":1", first.id + ":0", first.id + ":1", third.id + ":0", third.id + ":1"].join(' ')));
				checks.push(same("With each part before its ends", names(stops.drawn_ends(document, true)).startsWith(second.id + ' ' + second.id + ":0"), true));
				const step = (last, at, direction, leap) => stops.step(ends, last, at, direction, leap).key;
				checks.push(same("From nowhere, forward", step(null, null, 1), second.id + ":0"), same("From nowhere, back", step(null, null, -1), third.id + ":1"), same("From nowhere, back to a part", step(null, null, -1, true), third.id + ":0"));
				checks.push(same("From between, the nearest", step(null, [18, 3], 1), first.id + ":0"), same("From right there, on", step(null, [20, 1], 1), first.id + ":1"), same("Back from right there", step(null, [20, 1], -1), second.id + ":1"));
				checks.push(same("To another part", step(second.id + ":0", [0, 0], 1, true), first.id + ":0"), same("Back to another part, its first end", step(third.id + ":1", [10, 10], -1, true), first.id + ":0"));
				checks.push(same("After the last the first", step(third.id + ":1", [10, 10], 1), second.id + ":0"), same("A key that is gone counts for nothing", step("R99:0", [0, 0], 1), second.id + ":1"));
				checks.push(same("On an empty board", stops.step([], null, null, 1), null), same("One thing alone", stops.step([things[0]], things[0].key, null, 1).key, things[0].key));
				checks.push(same("Which of how many", JSON.stringify(stops.place(ends, first.id)), JSON.stringify({ place: 2, count: 3 })));
				checks.push(same("The middle of a wire with a corner", stops.on_wire([[0, 0], [4, 0], [4, 8]]).join(), "4,2"), same("Of one of no length", stops.on_wire([[3, 3], [3, 3]]).join(), "3,3"));
				return checks;
			}
		},
		{
			id: "keyboard_everywhere",
			group: "Keyboard",
			title: "Everything in every example",
			about: "The keyboard goes through each example's sheet and breadboard, its blocks' insides too: every part, note, probe and board comes once and then the first again, forward and back; and so does every end of every part, each at the point, or in the hole, where it is.",
			run: () => {
				const checks = [];
				const wrong = [];
				const count = { things: 0, ends: 0, holes: 0 };
				const look = (name, list, wanted) => {
					const [on, back] = [walked(list, 1), walked(list, -1)];
					if (list.length !== wanted) wrong.push(name + ": " + list.length + " of " + wanted);
					if (!on.around || !back.around) wrong.push(name + ": not each once");
					else if (on.keys.join() !== back.keys.reverse().join()) wrong.push(name + ": back is another way");
					if (!whole(list)) wrong.push(name + ": between the grid's points");
				};
				const look_at_sheet = (name, document) => {
					let ends = 0;
					for (const part of document.parts) ends += parts.terminals(part).length;
					look(name, stops.drawn(document), document.parts.length + document.notes.length + document.probes.length);
					look(name + ", wires", stops.drawn(document, true), document.wires.length);
					const list = stops.drawn_ends(document);
					look(name + ", ends", list, ends);
					const by_id = new Map();
					for (const part of document.parts) by_id.set(part.id, part);
					for (const { id, at, terminal } of list)
						if (at.join() !== parts.terminals(by_id.get(id))[terminal].join()) wrong.push(name + ": " + id + " end " + terminal + " is elsewhere");
					// A wire's stop is on the wire.
					for (const { id, at } of stops.drawn(document, true)) {
						let points = [];
						for (const wire of document.wires)
							if (wire.id === id) points = wire.points;
						let on = false;
						for (let index = 0; index < points.length - 1; index++) on = on || circuit.on_segment(at, points[index], points[index + 1]);
						if (!on) wrong.push(name + ": " + id + "'s stop is beside it");
					}
					count.things += document.parts.length;
					count.ends += ends;
				};
				for (const { id } of circuit.examples) {
					const document = opened(id);
					look_at_sheet(id, document);
					if (breadboard.in_use(document)) {
						const laid = breadboard.wiring(document, circuit.connections(document), null);
						look(id + ", breadboard", stops.laid(document, laid.spots, new Map()), document.boards.length + laid.spots.size);
						look(id + ", jumpers", stops.laid(document, laid.spots, new Map(), true), document.jumpers.length);
						const list = stops.laid_ends(document, laid, (lead) => lead.hole);
						let leads = 0;
						for (const lead of laid.leads)
							if (lead.hole && lead.terminal !== null) leads++;
						look(id + ", leads", list, leads);
						for (const { at } of list)
							if (!breadboard.hole_at(document, at[0], at[1])) wrong.push(id + ": an end in no hole");
						count.holes += leads;
					}
					for (const block of document.blocks || []) look_at_sheet(id + ", inside " + block.name, Object.assign(circuit.empty(), { parts: block.parts, wires: block.wires, notes: block.notes || [], blocks: document.blocks }));
				}
				checks.push(same("Not reached, reached twice, or elsewhere", wrong.slice(0, 5).join("; ") || "none", "none"));
				checks.push(check("Parts", count.things > 1000, count.things, "> 1000"), check("Their ends", count.ends > 3000, count.ends, "> 3000"), check("Leads in holes", count.holes > 200, count.holes, "> 200"));
				return checks;
			}
		},
		{
			id: "keyboard_arrowheads",
			group: "Less motion",
			title: "Arrowheads that stand still",
			about: "Where the device asks for less motion, arrowheads take the place of the dots that move. They show a current's way, and its size as the dots' speed does: full from the current at which a dot moves by one grid square a second, three quarters of it for a tenth. A current below ABSTOL, which the solver does not tell from none, has none. With an alternating current they change twice a second at most and point both ways, instead of flickering.",
			run: () => {
				const checks = [];
				const settings = { current_scale: 5e-3, options: {} };
				const told = (arrow) => arrow ? { 1: "on", [-1]: "back", 0: "both ways" }[arrow.way] + ", " + arrow.size.toFixed(2) : "none";
				for (const [current, wanted] of [[5e-3, "on, 1.00"], [-5e-3, "back, 1.00"], [2, "on, 1.00"], [5e-4, "on, 0.75"], [-5e-5, "back, 0.50"], [1e-12, "on, 0.40"], [9e-13, "none"], [0, "none"], [null, "none"]]) checks.push(same(current + " A", told(arrows.of(current, current, settings)), wanted));
				checks.push(same("9e-13 A, with ABSTOL at 0.1 pA", told(arrows.of(9e-13, 9e-13, { current_scale: 5e-3, options: { abstol: 1e-13 } })), "on, 0.40"));
				for (const [least, most, wanted] of [[-1.8e-13, 1.8e-13, "none"], [-5e-3, 5e-3, "both ways, 1.00"], [-1e-3, 5e-3, "both ways, 1.00"], [-4e-4, 5e-3, "on, 1.00"], [-5e-3, 1e-4, "back, 1.00"]]) checks.push(same("From " + least + " A to " + most + " A", told(arrows.of(least, most, settings)), wanted));
				/*
					What is drawn of a current in each of 600 frames, ten seconds at 60 a second, from a circuit of its own: { changes: [the time, what is drawn from then on], the first one included, closest: the shortest time between two of them after that }.
				*/
				const watched = (current) => {
					const compiled = {};
					const changes = [];
					let closest = Infinity;
					for (let frame = 0; frame < 600; frame++) {
						arrows.look(new Map([[compiled, [["s0", current(frame / 60)]]]]), 1 / 60, settings);
						const drawn = told(arrows.shown(compiled, true).get("s0").arrow);
						const last = changes[changes.length - 1];
						if (last && last[1] === drawn) continue;
						// The first two may follow each other at once: a circuit's first frame has the currents of before.
						if (changes.length > 1) closest = Math.min(closest, frame / 60 - last[0]);
						changes.push([frame / 60, drawn]);
					}
					return { changes: changes, closest: closest };
				};
				const sine = (frequency) => (time) => 5e-3 * Math.sin(2 * Math.PI * frequency * time);
				for (const frequency of [1.3, 3, 7.3, 24, 50, 400.1]) {
					const { changes, closest } = watched(sine(frequency));
					let [flips, last] = [0, ''];
					for (const [time, drawn] of changes) {
						if (time > 1.1 && !drawn.startsWith("both ways")) flips++;
						last = drawn;
					}
					checks.push(same("A sine at " + frequency + " Hz, from a second on: other than both ways", flips, 0), same("In the end", last.split(", ")[0], "both ways"), check("The shortest time between two changes, in seconds", closest >= 0.49, closest === Infinity ? "none" : closest.toFixed(2), "0.5"));
				}
				// Two whole periods.
				const slow = watched(sine(0.2));
				const ways = [];
				for (const [, drawn] of slow.changes) {
					const [way] = drawn.split(", ");
					if ((way === "on" || way === "back") && ways[ways.length - 1] !== way) ways.push(way);
				}
				checks.push(same("At 0.2 Hz it turns with the current, over both ways", ways.join(' '), "on back on back"), check("The shortest time between two changes, in seconds", slow.closest >= 0.49, slow.closest.toFixed(2), "0.5"));
				checks.push(same("A steady one never changes", watched(() => 3e-3).changes.length, 1));
				const switched = watched((time) => time < 4 ? 5e-3 : time < 7 ? -5e-4 : 0).changes;
				checks.push(same("A switch that turns it, at 4 s", switched[1][1], "back, 0.75"), near("At once", switched[1][0], 4, 0.02, "second"), same("And one that ends it, at 7 s", switched[2][1], "none"), near("At once", switched[2][0], 7, 0.02, "second"), same("Nothing in between", switched.length, 3));
				// The circuit's first frame after a switch still has the current of before.
				const late = watched((time) => time < 0.04 ? 5e-3 : -5e-3).changes;
				checks.push(near("The first change after a switch", late[1][0], 0.04, 0.02, "second"));
				const rectified = watched((time) => Math.max(0, sine(7.3)(time))).changes;
				checks.push(same("A current that comes in pulses points one way, at its peak's size", rectified[rectified.length - 1][1], "on, 1.00"), check("It stays so", rectified.length <= 3, rectified.length, 3));
				const [one, other] = [{}, {}];
				arrows.look(new Map([[one, [["s0", 5e-3], ["s1", 5e-3]]]]), 1 / 60, settings);
				arrows.look(new Map([[other, [["s0", -5e-3]]]]), 1 / 60, settings);
				checks.push(same("Of another circuit nothing is kept", arrows.shown(other, true).size, 1), same("What a circuit had before is gone", arrows.shown(one, true).size, 0));
				checks.push(same("Paused, each is drawn as the numbers name it", arrows.shown(other, false).size, 0));
				// A circuit and what is inside its blocks, which show at once.
				const sheets = (current) => new Map([[one, [["s0", current]]], [other, [["s0", -current]]]]);
				arrows.look(sheets(5e-3), 1 / 60, settings);
				arrows.look(sheets(5e-3), 1 / 60, settings);
				checks.push(same("Two sheets at once, each with its own", told(arrows.shown(one, true).get("s0").arrow) + "; " + told(arrows.shown(other, true).get("s0").arrow), "on, 1.00; back, 1.00"));
				// With a duration there, however short, every change of style is a transition, and a canvas takes the size that it had before.
				const [, less] = /@media \(prefers-reduced-motion: reduce\) \{\s*\* \{([^}]*)\}/.exec(file_system.readFileSync(path.join(__dirname, "../../../styles/core.css"), "utf8"));
				checks.push(same("How long the site's transitions take there", /transition-duration:\s*(\S+)/.exec(less)[1], "0s"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
