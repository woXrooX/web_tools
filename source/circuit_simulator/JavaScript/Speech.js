/*
	circuit_simulator: what the page says aloud through a screen reader about what is drawn (roadmap step 9.7), as text and without the DOM: a canvas shows a circuit to the eye alone. App.js asks for it and hands it to
	Announcer.js. Every number in it comes from the caller, who takes it where the panel does.

	What each thing is called: a part by its id, its type and its caption, "R1, resistor, 1 kΩ", with the state of a switch; one of its ends by what the panel calls it, "D1 anode", "R1 end 2"; a wire by what it joins.
	Places on the schematic are grid points, x to the right and y down, as in the format for AI (Spec.js), and on the breadboard the names of holes.

	What a change did (compare, changes) is found by comparing the open sheet with how it was (glance), so that an edit, an undo, a paste and a move by hand all tell the same: what is gone, what is new, what is another.
	Texts that the interface shows are said as they are, but for what a voice leaves out or gets wrong: units, signs and the dots between things (aloud; Units.words).
*/
class Speech {
	/////////////////////////// Static

	/////////// Variables

	// How many things a list names before it counts the rest.
	static #most = 6;


	/////////// APIs

	// A thing of the open sheet by its id: a part, a wire, a probe, a note, a breadboard, a jumper or a strip; '' for none.
	static thing(document, id) {
		for (const part of document.parts)
			if (part.id === id) return this.part(part);
		for (const wire of document.wires)
			if (wire.id === id) return this.wire(document, wire);
		for (const note of document.notes)
			if (note.id === id) return "note: " + note.text;
		for (const probe of document.probes)
			if (probe.id === id) return this.#probe(document, probe);
		for (const board of document.boards)
			if (board.id === id) return id + ", breadboard " + Breadboard.type(board).label;
		for (const jumper of document.jumpers)
			if (jumper.id === id) return this.jumper(document, jumper);
		return Breadboard.strip_holes(document, id).length ? Breadboard.strip_text(document, id) : '';
	}

	// A part: "R1, resistor, 1 kΩ", "S1, switch, open".
	static part(part) {
		const definition = Parts.types[part.type];
		const told = [part.id, Panel.in_a_line(definition.label)];
		const caption = definition.said ? definition.said(part) : Parts.caption(part).trim();
		if (caption && !definition.label.includes(caption)) told.push(caption);
		const state = this.state(part);
		if (state) told.push(state);
		return told.join(", ");
	}

	// The state of a switch, a button or a logic input, or the way that a pull-up or pull-down pulls, in a word; '' for a part without one.
	static state(part) {
		if (part.type === "logic_pull") return part.values.way;
		const { state } = Parts.types[part.type];
		if (!state) return '';
		const on = Boolean(part.values[state.key]);
		if (state.key === "on") return on ? '1' : '0';
		if (state.momentary) return on ? "pressed" : "not pressed";
		return on ? "closed" : "open";
	}

	// One end of a part, by its index: "R1 end 2", "D1 anode"; a marker by itself, "GND1, ground", as it has but one.
	static end(part, index) {
		return Parts.types[part.type].marker ? this.part(part) : part.id + ' ' + this.#lead(part, index);
	}

	/*
		A line of the list of what a board shows (BoardList.js): the thing, and where it is. On the breadboard a part is in its holes, "R1, resistor, 1 kΩ, in A12 and A16"; on the schematic its two or three ends are on nets, "R1, resistor, 1 kΩ: end 1 on node 2, end 2 on node 3". Of a chip's many pins its panel tells.
		net(point): the name of the net at a grid point.
	*/
	static item(document, id, breadboard, net) {
		const told = this.thing(document, id);
		let part = null;
		for (const other of document.parts)
			if (other.id === id) part = other;
		if (!part) return told;
		if (breadboard) return told + ", " + this.holes(document, part);
		const terminals = Parts.terminals(part);
		if (terminals.length < 2 || terminals.length > 3) return told;
		const ends = [];
		for (const [index, point] of terminals.entries()) {
			const name = net(point);
			ends.push(this.#lead(part, index) + (name === "not connected" || name === "not simulated" ? ' ' : " on ") + name);
		}
		return told + ": " + ends.join(", ");
	}

	// A name with its signs in words, as a voice may leave them out: "+ end" is "plus end", and Q with a bar "not Q".
	static signs(name) {
		return name.replace(/(\S)\u0305/g, "not $1").replace(/\+/g, " plus ").replace(/[−-](?!\w)/g, " minus ").replace(/\s+/g, ' ').trim();
	}

	// A wire, by what is at its two ends: "wire from R1 end 2 to D1 anode".
	static wire(document, wire) {
		const last = wire.points[wire.points.length - 1];
		return "wire " + wire.id + " from " + this.#wire_end(document, wire, wire.points[0]) + " to " + this.#wire_end(document, wire, last);
	}

	static jumper(document, jumper) {
		return "jumper " + jumper.id + " from " + this.#hole(document, jumper.from) + " to " + this.#hole(document, jumper.to);
	}

	/*
		What is at a grid point of the schematic, in the order in which a press there takes it: the ends there, a probe, the parts and notes whose box it is in, the wires through it; "nothing" else. The place itself follows.
	*/
	static at(document, point) {
		const told = this.#ends(document, point);
		for (const probe of document.probes) {
			const place = Circuit.probe_place(document, probe);
			if (place && Math.round(place.point[0]) === point[0] && Math.round(place.point[1]) === point[1]) told.push(this.thing(document, probe.id));
		}
		if (!told.length)
			for (const part of document.parts) {
				const box = Parts.bounds(part);
				if (point[0] >= box.left && point[0] <= box.right && point[1] >= box.top && point[1] <= box.bottom) told.push(this.part(part));
			}
		const wires = [];
		for (const wire of document.wires)
			if (this.#on_wire(point, wire.points)) wires.push(wire.id);
		if (wires.length) told.push((wires.length > 1 ? "wires " : "wire ") + this.list(wires));
		return (told.length ? told.join(", ") : "nothing") + ", " + this.place(point);
	}

	// A grid point.
	static place([x, y]) {
		return "at " + this.#number(x) + ", " + this.#number(y);
	}

	// What is in a hole of the breadboard, and what it is a hole of; or what lies there. wiring: Breadboard.wiring's.
	static at_hole(document, wiring, point) {
		const hole = Breadboard.hole_at(document, point[0], point[1]);
		if (!hole) return "no hole";
		const told = [Breadboard.hole_text(document, hole)];
		for (const lead of wiring.leads)
			if (lead.hole && lead.hole.x === hole.x && lead.hole.y === hole.y) told.push(lead.terminal === null ? lead.part.id : this.end(lead.part, lead.terminal));
		for (const { jumper, holes } of wiring.jumpers)
			for (const end of holes)
				if (end && end.x === hole.x && end.y === hole.y) told.push("jumper " + jumper.id);
		if (told.length === 1) told.push("free");
		return told.join(", ");
	}

	// The holes a part's leads are in, "in A12 and A16", or that it is beside the boards.
	static holes(document, part) {
		if (!part.place) return "beside the breadboard";
		const names = [];
		const loose = [];
		const { tips, loose: hanging } = Breadboard.spot(part);
		for (let lead = 0; lead < tips.length; lead++) {
			const hole = hanging[lead] ? null : Breadboard.hole_at(document, tips[lead][0], tips[lead][1]);
			if (hole) names.push(Breadboard.hole_label(document, hole));
			else loose.push(lead);
		}
		// Of a package with many pins, the first says where the others are.
		if (names.length > 4) return "with its first pin in " + names[0];
		if (!names.length) return "in no hole";
		return "in " + this.list(names) + (loose.length ? ", " + loose.length + (loose.length === 1 ? " lead" : " leads") + " in no hole" : '');
	}

	// Where a part is, or would be put: its middle's grid point, or its holes; and what its ends touch there already, as nobody may have meant that.
	static outline(document, part, breadboard) {
		return this.#where(document, part, breadboard) + this.#touching(document, part, breadboard);
	}

	// How a part lies on the schematic: for one with two ends where each is, "anode at the left, cathode at the right", else how far it is turned.
	static facing(part) {
		const points = Parts.terminals(part);
		if (points.length === 2) {
			const told = [];
			for (let index = 0; index < 2; index++) {
				const [x, y] = [points[index][0] - points[1 - index][0], points[index][1] - points[1 - index][1]];
				told.push(this.end(part, index).slice(part.id.length + 1) + (Math.abs(x) >= Math.abs(y) ? (x < 0 ? " at the left" : " at the right") : y < 0 ? " at the top" : " at the bottom"));
			}
			return told.join(", ");
		}
		return "turned by " + part.rotation * 90 + " degrees" + (part.flip ? ", flipped" : '');
	}

	// Several names: "R1", "R1 and R2", "R1, R2 and R3"; of more than a few, how many more.
	static list(names) {
		const shown = names.length > this.#most ? names.slice(0, this.#most - 1) : names.slice();
		if (names.length > shown.length) shown.push(names.length - shown.length + " more");
		if (shown.length < 2) return shown.join('');
		return shown.slice(0, -1).join(", ") + " and " + shown[shown.length - 1];
	}

	// Things by their ids: parts, notes, probes and boards by name, wires and jumpers only counted: "R1, R2 and 3 wires".
	static things(document, ids) {
		return this.#counted(ids, this.#kinds(document));
	}

	/*
		How the open sheet is now, to compare with later (changes): Map(id -> { kind, text }), kind "part", "wire", "probe", "note", "board" or "jumper", text all of it.
	*/
	static glance(document) {
		const items = new Map();
		for (const [kind, list] of this.#lists(document))
			for (const item of list) items.set(item.id, this.glance_of(kind, item));
		return items;
	}

	// One thing as glance has it.
	static glance_of(kind, item) {
		return { kind: kind, text: JSON.stringify(item) };
	}

	// The open sheet beside a glance of before: { before, now (both as glance gives them), removed, added, altered (ids) }.
	static compare(before, document) {
		const now = this.glance(document);
		const [removed, added, altered] = [[], [], []];
		for (const id of before.keys())
			if (!now.has(id)) removed.push(id);
		for (const [id, { kind, text }] of now) {
			const was = before.get(id);
			if (!was || was.kind !== kind) added.push(id);
			else if (was.text !== text) altered.push(id);
		}
		return { before: before, now: now, removed: removed, added: added, altered: altered };
	}

	/*
		What changed on the open sheet, compare's, in sentences, or '' for nothing. breadboard: whether places are said as those on the breadboard. Wires and jumpers that only follow a part are left out.
	*/
	static changes({ before, now, removed, added, altered }, document, breadboard = false) {
		const told = [];
		if (removed.length) told.push("Removed " + this.#counted(removed, before) + '.');
		if (added.length === 1) told.push(this.sentence("Added " + this.#placed(document, added[0], breadboard)));
		else if (added.length) told.push("Added " + this.#counted(added, now) + '.');
		const alone = [];
		for (const id of altered)
			if (!["wire", "jumper"].includes(now.get(id).kind)) alone.push(id);
		// A wire or a jumper is told only when nothing else changed: with a part that moves, its wires follow.
		const main = alone.length ? alone : removed.length || added.length ? [] : altered;
		if (main.length === 1) told.push(this.#altered(document, main[0], before.get(main[0]), breadboard));
		else if (main.length) {
			let moved = true;
			for (const id of main) moved = moved && this.#moved(before.get(id), now.get(id));
			told.push((moved ? "Moved " : "Changed ") + this.#counted(main, now) + '.');
		}
		return told.join(' ');
	}

	// What a sheet holds, "4 parts, 5 wires and 1 probe"; for the breadboard what is on it, "1 breadboard, 5 parts on it, 2 beside it and 3 jumpers"; "nothing yet" when that is all.
	static count(document, breadboard = false) {
		const counted = (number, word) => number + ' ' + word + (number === 1 ? '' : 's');
		const told = [];
		const add = (number, word, after = '') => {
			if (number) told.push(counted(number, word) + after);
		};
		if (breadboard) {
			let placed = 0;
			for (const part of document.parts)
				if (part.place) placed++;
			add(document.boards.length, "breadboard");
			add(placed, "part", " on it");
			if (placed < document.parts.length) told.push(document.parts.length - placed + (placed ? " beside it" : " parts beside it"));
			add(document.jumpers.length, "jumper");
		}
		else {
			add(document.parts.length, "part");
			add(document.wires.length, "wire");
		}
		add(document.probes.length, "probe");
		if (!breadboard) add(document.notes.length, "note");
		return told.length ? this.list(told) : "nothing yet";
	}

	// A view of a sheet with what it holds: "Schematic: 4 parts and 5 wires".
	static view(document, breadboard = false) {
		return (breadboard ? "Breadboard: " : "Schematic: ") + this.count(document, breadboard);
	}

	// Rows of a name and what it reads, { label, text }, in a line: "Voltage 4.995 V, current 5 mA". A chip's pin is told as one: pin 3 of the name A, "3 A", is no current.
	static readings(rows) {
		const told = [];
		for (const { label, text } of rows) told.push((told.length ? Panel.in_a_line(label) : label).replace(/^(\d+) (?=\S)/, "pin $1, ") + ' ' + text);
		return told.join(", ");
	}

	// A text up to the end of its first sentence.
	static first_sentence(text) {
		const [first] = /^.*?[.!?](?=\s|$)/s.exec(text) || [text];
		return first;
	}

	// A text as a sentence: with a full stop, unless it ends in one already.
	static sentence(text) {
		return /[.!?…]$/.test(text) ? text : text + '.';
	}

	// A text of the interface as a voice should have it: its units and signs in words, "to" where dots stand between two numbers, as in Q[3..0], and a pause where a dot or two spaces stand between things.
	static aloud(text) {
		const told = Units.words(text).replace(/\s*·\s*| {2,}/g, ", ").replace(/\s*…\s*(?=(minus )?[-\d])/g, " to ").replace(/\[(\d+)\.\.(\d+)\]/g, " $1 to $2").replace(/(\S)\u0305/g, "not $1");
		return told.replace(/(^|[\s(])\+(?=\d)/g, "$1plus ").replace(/(^|[\s(])[−-](?=\d)/g, "$1minus ").replace(/ − /g, " minus ").replace(/(^|[\s(])–(?=$|[\s,.;:)])/g, "$1no value").replace(/\s+/g, ' ').trim();
	}


	/////////// Helpers

	static #lists(document) {
		return [["part", document.parts], ["wire", document.wires], ["probe", document.probes], ["note", document.notes], ["board", document.boards], ["jumper", document.jumpers]];
	}

	static #kinds(document) {
		const items = new Map();
		for (const [kind, list] of this.#lists(document))
			for (const item of list) items.set(item.id, { kind: kind });
		return items;
	}

	static #counted(ids, items) {
		const names = [];
		const count = { wire: 0, jumper: 0 };
		for (const id of ids) {
			const { kind } = items.get(id) || { kind: "part" };
			if (kind in count) count[kind]++;
			else names.push(id);
		}
		// Alone, a wire is called by its name.
		if (!names.length && count.wire + count.jumper === 1) return (count.wire ? "wire " : "jumper ") + Array.from(ids)[0];
		const told = names.length > this.#most ? [names.length + " things"] : names;
		for (const [kind, number] of Object.entries(count))
			if (number) told.push(number + ' ' + kind + (number === 1 ? '' : 's'));
		return this.list(told);
	}

	// A new thing with where it is.
	static #placed(document, id, breadboard) {
		for (const part of document.parts)
			if (part.id === id) return this.part(part) + ", " + this.outline(document, part, breadboard);
		return this.thing(document, id);
	}

	static #where(document, part, breadboard) {
		if (breadboard) return this.holes(document, part);
		const [x, y] = Parts.middle(part);
		return this.place([Math.round(x), Math.round(y)]);
	}

	// What the ends of a part touch on the schematic, in a sentence of its own, and of more than a few how many more do; '' for nothing.
	static #touching(document, part, breadboard) {
		if (breadboard) return '';
		const told = [];
		const points = Parts.terminals(part);
		for (let index = 0; index < points.length; index++) {
			const others = [];
			for (const other of document.parts) {
				if (other === part) continue;
				const ends = Parts.terminals(other);
				for (let end = 0; end < ends.length; end++)
					if (ends[end][0] === points[index][0] && ends[end][1] === points[index][1]) others.push(this.end(other, end));
			}
			for (const wire of document.wires)
				if (this.#on_wire(points[index], wire.points)) others.push("wire " + wire.id);
			if (others.length && points.length === 1) return ", on " + this.list(others);
			if (others.length) told.push(this.end(part, index) + " is on " + this.list(others));
		}
		if (!told.length) return '';
		const shown = told.length > this.#most ? told.slice(0, this.#most - 1) : told;
		return ". " + shown.join(", ") + (told.length > shown.length ? ", and " + (told.length - shown.length) + " more of its ends are on something" : '');
	}

	// Whether a thing is where it was not, and is else as it was.
	static #moved(was, now) {
		const [before, after] = [JSON.parse(was.text), JSON.parse(now.text)];
		for (const key of ['x', 'y', "place", "from", "to"]) {
			delete before[key];
			delete after[key];
		}
		return JSON.stringify(before) === JSON.stringify(after);
	}

	// A thing that is another than it was: where it is when it moved, else what it is now.
	static #altered(document, id, { text }, breadboard) {
		const was = JSON.parse(text);
		for (const part of document.parts) {
			if (part.id !== id) continue;
			const place = (item) => JSON.stringify(breadboard ? item.place : [item.x, item.y, item.rotation, item.flip]);
			if (place(was) !== place(part)) {
				const turned = !breadboard && (was.rotation !== part.rotation || Boolean(was.flip) !== Boolean(part.flip));
				return id + (turned ? " turned, " + this.facing(part) + ", " : ' ') + this.#where(document, part, breadboard) + '.';
			}
			return this.part(part) + '.';
		}
		for (const note of document.notes)
			if (note.id === id && note.text === was.text) return "Note " + this.place([note.x, note.y]) + '.';
		return this.sentence(this.thing(document, id));
	}

	// A probe, by what it clips on: "P1, voltage probe at R1 end 2", "P2, current probe on R1".
	static #probe(document, probe) {
		const told = probe.id + ", " + Panel.in_a_line(Panel.probe_kinds[probe.kind || "voltage"]);
		if (probe.part) return told + " on " + probe.part;
		const place = Circuit.probe_place(document, probe);
		if (!place) return told;
		const at = (point) => this.#wire_end(document, null, point);
		return told + (place.reference ? " between " + at(place.point) + " and " + at(place.reference) : " at " + at(place.point));
	}

	// The name of a part's end in a sentence. The panel's ends in the terminal's number, which tells nothing more.
	static #lead(part, index) {
		return this.signs(Panel.in_a_line(Panel.lead_name(part, index).replace(/, \d+$/, '')));
	}

	// The ends of parts at a grid point.
	static #ends(document, point) {
		const ends = [];
		for (const part of document.parts) {
			const points = Parts.terminals(part);
			for (let index = 0; index < points.length; index++)
				if (points[index][0] === point[0] && points[index][1] === point[1]) ends.push(this.end(part, index));
		}
		return ends;
	}

	// What a wire ends on, or what a probe clips on (wire null).
	static #wire_end(document, wire, point) {
		const ends = this.#ends(document, point);
		if (ends.length) return ends[0];
		for (const other of document.wires)
			if (other !== wire && this.#on_wire(point, other.points)) return "wire " + other.id;
		return (wire ? "a loose end " : "nothing ") + this.place(point);
	}

	static #on_wire(point, points) {
		for (let index = 0; index < points.length - 1; index++)
			if (Circuit.on_segment(point, points[index], points[index + 1])) return true;
		return false;
	}

	static #hole(document, point) {
		const hole = Breadboard.hole_at(document, point[0], point[1]);
		return hole ? Breadboard.hole_text(document, hole) : "no hole";
	}

	static #number(value) {
		return value < 0 ? "minus " + -value : String(value);
	}
}
