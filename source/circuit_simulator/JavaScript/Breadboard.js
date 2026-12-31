/*
	circuit_simulator: breadboards, and what is joined on them (roadmap step 5.1), without the DOM. Circuit.js builds the
	netlist with it, Bench.js draws what it works out, and Node tests it (Tests/breadboard.js).

	The plane: everything on it lies on one lattice of 2.54 mm, the distance between holes, x to the right and y down, in
	whole holes. A board's x and y are the place of its column 1 in its top row, and its rotation turns it about that hole by quarter turns.
	A hole is named by its board and, as printed on it, its row and column, "BB1 A12", or its rail and column, "BB1 top+ 12".

	Strips: a spring under each group of holes joins them. A column has two, rows A to E and rows F to J, which the channel between
	them keeps apart; a power rail is one along the whole board, or two where the rail is split. One strip is one node.
	Leads and jumpers: a lead in a hole joins its terminal to that hole's strip, and a jumper joins the strips of its two
	ends. Two pins of a package that are joined inside it (Packages.js) join their strips. Nothing else joins on a breadboard:
	wires that cross do not touch.

	One netlist, two views: a part exists once, with a place in the schematic and, when it has been put there, a place on the
	breadboard (part.place). wiring joins what either view joins: the terminals the schematic connects (Circuit.connections)
	and those the breadboard does, so a circuit can be drawn in one, built in the other, or both. The connections of the netlist that one
	view has not got are its dashed lines (missing): for each net, the pieces its own conductors leave apart, joined by the
	shortest lines from piece to piece (a minimum spanning tree, by Prim's method, between the nearest points of the pieces). They are
	worked out from the netlist each time and never stored, so the views cannot disagree. A name joins in the schematic,
	and so do ground symbols; on the breadboard only metal does, so two strips with a ground flag each still need a wire.
	A part without a place lies in the tray, in rows under the boards that are worked out too (Tray.js). There the pins of one net are joined by a lane between the rows, and the lane with each piece of
	the net on the boards that is nearest to it: missing has these lines too. lines is how all of them are drawn, so that none lies on another net's or on a jumper: in the tray in lanes, and over the
	boards on ways between the holes (Ways.js).

	Mistakes (mistakes, roadmap step 5.3): a lead in no hole, two leads in one hole, a part whose leads one strip joins, the
	two halves of a split rail used as if they were one, leads that do not reach. Each is reported, and what it does to the circuit is simulated as it is.

	Wiring that is long for its signals (long, roadmap step 8.6). Every model here takes a net as one point, which holds while the circuit is small beside the waves on it. The usual limit is a tenth of the wavelength at
	the highest frequency that matters, and in an edge that is 1 over the time it takes, whatever the clock's rate (B. Adamczyk, Basic EMC Rules, In Compliance Magazine, https://incompliancemag.com/basic-emc-rules/, after C. R.
	Paul, Introduction to Electromagnetic Compatibility). Waves along a wire are slower than light, so the limit with the speed of light, taken here, is the most it can be: 30 mm for an edge of 1 ns. What drives a net by
	itself is known (Parts.signals): a source, a generator, the output of a logic chip. What a transistor or an op-amp makes is not, nor what is left of an edge behind a resistor: there nothing is reported, and a resistor
	in series at the driver is what takes in the waves that come back.

	Parasitics (roadmap step 5.4), when the circuit's setting parasitics is on: each lead meets its strip through a
	contact's resistance, and so does each end of a jumper; a rail has resistance along it; and neighbouring strips have a capacitance between them.
	The numbers and their sources are in parasitics. A strip that nothing uses floats, so it hands a part of that
	capacitance on: C / (k + 1) across k of them, worked out exactly by eliminating each floating strip (the star-mesh
	transform). A connection the breadboard has not got (a dashed line) is then an ideal one along its dashed line, so
	the schematic's wires never short the breadboard's own path. Left out, and said in the interface: the capacitance of
	the rails and across the channel, a strip's own resistance along its five holes, a jumper's, and every inductance.
	With parasitics off, a strip, a rail and a jumper are ideal, and the netlist is the same as that of the circuit drawn as a schematic.
*/
class Breadboard {
	/////////////////////////// Static

	/////////// Variables

	/*
		The boards, each from its maker's datasheet. columns; rows, the letters of its rows from the top with their y from its top row, which
		upper and lower halves the channel splits; rails, each [y, sign, side]; rail_groups, the first and last column of each group of
		rail holes; split, the column after which its rails are broken, or null for rails that run through. width and height in mm.
		current (A) and voltage (V), its ratings, null where its maker gives none; wire, the thinnest and thickest wire its holes take, in mm.
		The places of the holes: the CC0 KiCad copy of an 830-hole board (SBB830) and Fritzing's drawings, which agree.
	*/
	static types = {
		bb830: {
			label: "BusBoard BB830", names: "bb830 830 full_size full", holes: 830, columns: 63,
			rows: Breadboard.#rows(4), rails: Breadboard.#rails(18), rail_groups: Breadboard.#groups(3, 10), split: null,
			width: 165.1, height: 54.6, current: 2, voltage: 36, wire: [0.4, 0.7],
			about: "The board of Ben Eater's kits: 63 columns, and four rails that each run its whole length.",
			source: "BusBoard Prototype Systems, BB830 datasheet (BPS-DAT-(BB830)): 830 holes, 36 V, 2 A, wires of 21 to 26 AWG, 0.4 to 0.7 mm; one continuous rail on either side (its FAQ)"
		},
		prt_12615: {
			label: "SparkFun PRT-12615, split rails", names: "prt12615 sparkfun_prt_12615 split split_rail split_rails sparkfun_830", holes: 830, columns: 63,
			rows: Breadboard.#rows(4), rails: Breadboard.#rails(18), rail_groups: Breadboard.#groups(3, 10), split: 32,
			width: 165.1, height: 54.29, current: null, voltage: null, wire: [0.286, 0.812],
			about: "63 columns, and rails broken in the middle: each is two, until a jumper joins its halves.",
			source: `SparkFun, PRT-12615: 63 columns, 10 rows, "2 split power buses", wires of 20 to 29 AWG; it gives no rating for current or voltage`
		},
		bb400: {
			label: "BusBoard BB400", names: "bb400 400 half_size half", holes: 400, columns: 30,
			rows: Breadboard.#rows(4), rails: Breadboard.#rails(18), rail_groups: Breadboard.#groups(1, 5), split: null,
			width: 84, height: 54.3, current: 2, voltage: 36, wire: [0.4, 0.7],
			about: "Half the length: 30 columns, and four rails that run through. Its rail holes are drawn in line with the columns; a real one's sit up to half a hole beside them, which joins nothing else.",
			source: "BusBoard Prototype Systems, BB400: 400 holes, 36 V, 2 A, wires of 21 to 26 AWG, 0.4 to 0.7 mm"
		},
		bb300: {
			label: "BusBoard BB300, no rails", names: "bb300 300", holes: 300, columns: 30,
			rows: Breadboard.#rows(0), rails: [], rail_groups: [], split: null,
			width: 84, height: 35.5, current: 2, voltage: 36, wire: [0.4, 0.7],
			about: "30 columns and no rails.",
			source: "BusBoard Prototype Systems, BB300: 300 holes, 36 V, 2 A, wires of 21 to 26 AWG, 0.4 to 0.7 mm"
		},
		bb170: {
			label: "BusBoard BB170, mini", names: "bb170 170 mini", holes: 170, columns: 17,
			rows: Breadboard.#rows(0), rails: [], rail_groups: [], split: null,
			width: 45.7, height: 35.6, current: 2, voltage: 36, wire: [0.4, 0.7],
			about: "The small one: 17 columns and no rails.",
			source: "BusBoard Prototype Systems, BB170 datasheet: 170 holes, 36 V, 2 A at most, wires of 21 to 26 AWG, 0.4 to 0.7 mm"
		}
	};
	static order = ["bb830", "prt_12615", "bb400", "bb300", "bb170"];
	// Words that any board's name may have beside its own (type_named).
	static #common_words = ["breadboard", "solderless", "board", "busboard", "bb", "tie", "point", "points", "hole", "holes", "pin"];

	// The insulation colours of jumpers, the first two for the + and − rails (default_color).
	static jumper_colors = ["red", "black", "yellow", "green", "blue", "white", "orange", "brown", "violet", "grey"];

	/*
		What a breadboard adds to a circuit (roadmap step 5.4; see "Parasitics" in the header):
		contact, a contact's resistance in ohms, and rail, a rail's in ohms per metre: Aaron Dahlen, DigiKey TechForum,
		2023-11-13, measured with four wires at 0.5 A and 22 AWG on a new board: 10 mΩ per contact, 11 mΩ per inch. He
		measured 50 mΩ per contact on older boards.
		strips, the capacitance between two neighbouring strips of five holes, in farads: 2.5 pF, measured with a
		Boonton 72C (Jeroen Belleman and Phil Hobbs, sci.electronics.design). Dahlen gives 2 to 5 pF.
	*/
	static parasitics = { contact: 10e-3, rail: 11e-3 / 25.4e-3, strips: 2.5e-12 };

	// The holes of each type of board, made once: Map(type -> { list, at: Map("x,y" -> hole), named: Map(name -> hole) }).
	static #maps = new Map();


	/////////// APIs

	// A board's type.
	static type(board) {
		return this.types[board.type];
	}

	/*
		The type a name means (roadmap step 2.10's drift): its key, its label or one of its other names, also among words that any board's
		name may have, as "BB 400", "breadboard 400" or "half-size breadboard"; "breadboard" alone is the first. null for none.
	*/
	static type_named(name) {
		if (typeof name !== "string") return null;
		if (Object.hasOwn(this.types, name)) return name;
		const key = Parts.alias_key(name);
		if (!key) return null;
		const own = [];
		for (const word of key.split('_'))
			if (!this.#common_words.includes(word)) own.push(word);
		if (!own.length) return this.order[0];
		const rest = own.join('_');
		for (const type of this.order)
			if (rest === type || key === Parts.alias_key(this.types[type].label) || this.types[type].names.split(' ').includes(rest)) return type;
		return null;
	}

	/*
		The holes of a type of board: [{ x, y, column, row, strip, name }], x and y from its column 1 and its top row, strip
		its strip's key on the board: "u12" and "l12", the upper and lower strip of column 12; "top+", "top-", "bottom+" and "bottom-",
		its rails, with 1 or 2 after it for the halves of a split one. name as printed: "a12", "top+ 12".
	*/
	static holes(type) {
		return this.#map(type).list;
	}

	// The hole at a point of the plane: { board, x, y, column, row, strip, name }, with the board's id in strip ("BB1:u12"), or null for none.
	static hole_at(document, x, y) {
		for (const board of document.boards) {
			// Turned back about its column 1.
			const [dx, dy] = Packages.turned(x - board.x, y - board.y, (4 - (board.rotation || 0)) % 4);
			const hole = this.#map(board.type).at.get(Circuit.key(dx, dy));
			if (hole) return { board: board, x: x, y: y, column: hole.column, row: hole.row, strip: board.id + ':' + hole.strip, name: hole.name };
		}
		return null;
	}

	// Where a hole of a board is on the plane, from its place on the board.
	static hole_place(board, hole) {
		const [dx, dy] = Packages.turned(hole.x, hole.y, board.rotation || 0);
		return [board.x + dx, board.y + dy];
	}

	/*
		The point a hole's name means, or null: "BB1 A12", "BB1 top+ 12", a colon or a full stop for the space, capitals or not, and
		hole_text's words. A name without a board's id means the first board.
	*/
	static read_hole(document, text) {
		const given = String(text).trim().replace(/−/g, '-');
		let board = document.boards[0];
		let rest = given;
		for (const other of document.boards) {
			if (!given.toLowerCase().startsWith(other.id.toLowerCase()) || !/^[\s:.]/.test(given.slice(other.id.length))) continue;
			board = other;
			rest = given.slice(other.id.length + 1);
			break;
		}
		if (!board) return null;
		const name = rest.trim().toLowerCase().replace(/^(top|bottom)\s*([+-])(?:\s*rail)?(?:[\s:.,]|column)*(\d+)$/, "$1$2 $3").replace(/^([a-j])\s*(\d+)$/, "$1$2").replace(/^(\d+)\s*([a-j])$/, "$2$1");
		const hole = this.#map(board.type).named.get(name);
		return hole ? this.hole_place(board, hole) : null;
	}

	// A hole's name as it is printed on the board, short enough for a field: "A12", "top+ 12", or "BB1 A12" when the circuit has more than one board. read_hole reads it back.
	static hole_label(document, hole) {
		return (document.boards.length > 1 ? hole.board.id + ' ' : '') + (hole.row.length === 1 ? hole.name.toUpperCase() : hole.name.replace('-', '−'));
	}

	// A hole's name in a sentence: "A12", "top + rail, column 12", or "BB1 A12" when the circuit has more than one board.
	static hole_text(document, hole) {
		return this.hole_label(document, hole).replace(/(top|bottom)(.) /, "$1 $2 rail, column ");
	}

	// A strip in a sentence: "column 12, rows A to E", "the top + rail", "the left half of the top + rail"; with the board's id when there are several.
	static strip_text(document, strip) {
		const [id, key] = strip.split(':');
		const on = document.boards.length > 1 ? " of " + id : '';
		const rail = key.match(/^(top|bottom)([+-])([12]?)$/);
		if (rail) return (rail[3] ? "the " + (rail[3] === '1' ? "left" : "right") + " half of " : '') + "the " + rail[1] + ' ' + rail[2].replace('-', '−') + " rail" + on;
		return "column " + key.slice(1) + ", rows " + (key[0] === 'u' ? "F to J" : "A to E") + on;
	}

	// Every hole of a strip on the plane, [[x, y]].
	static strip_holes(document, strip) {
		const [id, key] = strip.split(':');
		const places = [];
		for (const board of document.boards) {
			if (board.id !== id) continue;
			for (const hole of this.#map(board.type).list)
				if (hole.strip === key) places.push(this.hole_place(board, hole));
		}
		return places;
	}

	// Gives the free holes of a strip, [[x, y]], as a function of it: those that nothing is in and that no part lies over. spots: the parts to look at; used: the keys (Circuit.key) of the places that something is in.
	static free_holes(document, spots, used) {
		const bodies = [];
		for (const part of document.parts) {
			const spot = spots.get(part.id);
			if (spot && spot.placed && Packages.of(part).mount !== "flag") bodies.push(this.body_box(part, spot));
		}
		return (strip) => {
			const holes = [];
			for (const [x, y] of this.strip_holes(document, strip)) {
				let covered = used.has(Circuit.key(x, y));
				for (const { left, top, right, bottom } of bodies) covered = covered || (x > left && x < right && y > top && y < bottom);
				if (!covered) holes.push([x, y]);
			}
			return holes;
		};
	}

	/*
		Where the net of a node of the breadboard is on the schematic, so that a probe or a measurement there shows in both views: the grid point of
		the terminal in this very hole (or null for any), or else of the first one on the node's strip, or else of the first on its net; null when no
		part is on it. wiring: wiring's result.
	*/
	static net_point(wiring, node, hole = null) {
		const net = wiring.net(node);
		let best = null;
		for (const lead of wiring.leads) {
			if (lead.terminal === null || wiring.net("pin:" + lead.part.id + ':' + lead.terminal) !== net) continue;
			let rank = 1;
			if (lead.hole && "strip:" + lead.hole.strip === node) rank = hole && lead.hole.x === hole.x && lead.hole.y === hole.y ? 3 : 2;
			if (!best || rank > best.rank) best = { rank: rank, point: Parts.terminals(lead.part)[lead.terminal] };
		}
		return best ? best.point.slice() : null;
	}

	// A board's edges on the plane, in holes: { left, top, right, bottom }.
	static board_box(board) {
		const type = this.type(board);
		const last = this.#last_row(type);
		const across = (type.width / Packages.pitch - (type.columns - 1)) / 2;
		const down = (type.height / Packages.pitch - last) / 2;
		const corners = [Packages.turned(-across, -down, board.rotation || 0), Packages.turned(type.columns - 1 + across, last + down, board.rotation || 0)];
		return {
			left: board.x + Math.min(corners[0][0], corners[1][0]),
			top: board.y + Math.min(corners[0][1], corners[1][1]),
			right: board.x + Math.max(corners[0][0], corners[1][0]),
			bottom: board.y + Math.max(corners[0][1], corners[1][1])
		};
	}

	// What a type of board is, in rows for the panel and the picker: [{ label, text }].
	static facts(key) {
		const type = this.types[key];
		let rails = "none";
		if (type.rails.length) rails = type.rails.length + ", each " + (type.split === null ? "one strip from end to end" : "broken in the middle: two strips");
		return [
			{ label: "Holes", text: String(type.holes) },
			{ label: "Columns", text: type.columns + ", each two strips of five: rows A to E, F to J" },
			{ label: "Rails", text: rails },
			{ label: "Rating", text: type.current === null ? "its maker gives no rating" : Units.format(type.current, "ampere") + " and " + Units.format(type.voltage, "volt") },
			{ label: "Wires", text: type.wire[0] + " to " + type.wire[1] + " mm thick" }
		];
	}

	// What a circuit's setting parasitics means, for wherever the interface says it (roadmap step 5.4).
	static parasitics_text(on) {
		const { contact, rail, strips } = this.parasitics;
		const numbers = [Units.format(contact, "ohm") + " for each contact", Units.format(rail * 25.4e-3, "ohm") + " for each inch of a rail", Units.format(strips, "farad") + " between neighbouring strips"];
		if (!on) return "Left out: the resistance of the breadboard's contacts and rails, and the capacitance between its strips, which on a real one are about " + this.#listed(numbers) + '.';
		return "Simulated, from measurements of real boards: " + this.#listed(numbers) + ". Still left out: the capacitance of the rails and across the channel, the resistance of strips and jumpers, and every inductance.";
	}

	// Whether anything is on the breadboard: a board, a jumper or a part's place.
	static in_use(document) {
		if (document.boards.length || document.jumpers.length) return true;
		for (const part of document.parts)
			if (part.place) return true;
		return false;
	}

	/*
		Where a part with a place has its leads: { x, y, rotation, tips, placed }, tips one [x, y] per lead in Packages' order. loose: for a
		box, whether each of its leads is in no hole, its end hanging beside the box.
	*/
	static spot(part) {
		const entry = Packages.of(part);
		const place = part.place;
		if (entry.mount === "rigid") return { x: place.x, y: place.y, rotation: place.rotation || 0, tips: Packages.pins(part, place.x, place.y, place.rotation || 0), placed: true, loose: [] };
		const tips = [];
		const loose = [];
		for (let lead = 0; lead < entry.leads.length; lead++) {
			const tip = place.leads[lead];
			loose.push(tip === null);
			tips.push(tip === null ? this.#hanging(part, place.x, place.y, lead) : tip);
		}
		return { x: entry.mount === "box" ? place.x : tips[0][0], y: entry.mount === "box" ? place.y : tips[0][1], rotation: 0, tips: tips, placed: true, loose: loose };
	}

	/*
		A part that has no place, as a spot (see spot), laid out from x, y as it would be placed there, with nothing in a hole. backward: whether one with two bent leads lies the other way round.
	*/
	static lying(part, x, y, backward = false) {
		const entry = Packages.of(part);
		const tips = [];
		const loose = [];
		if (entry.mount === "rigid") return { x: x, y: y, rotation: 0, tips: Packages.pins(part, x, y, 0), placed: false, loose: [] };
		for (let lead = 0; lead < entry.leads.length; lead++) {
			loose.push(true);
			tips.push(entry.mount === "box" ? this.#hanging(part, x, y, lead) : [x + (backward ? 1 - lead : lead) * Packages.span(part), y]);
		}
		return { x: x, y: y, rotation: 0, tips: tips, placed: false, loose: loose };
	}

	/*
		Every part of the breadboard view, Map(part id -> spot): those with a place, then in the tray those without (Tray.js), where wiring lays them.
		Ground symbols, net labels and power symbols are no things, so without a place they are not there.
	*/
	static spots(document) {
		const { spots, waiting } = this.#placed(document);
		return waiting.length ? this.wiring(document, Circuit.connections(document)).spots : spots;
	}

	/*
		A part's body on the plane, in holes: { x, y, width, height, angle, flat }, x and y its middle, turned by angle
		(radians, clockwise on the screen); flat is false for a part with bent leads that stands on end (Packages.lies_flat).
	*/
	static body(part, spot) {
		const entry = Packages.of(part);
		const form = Packages.form(part);
		const pitch = Packages.pitch;
		if (entry.mount === "box") return { x: spot.x + form.width / pitch / 2, y: spot.y + form.height / pitch / 2, width: form.width / pitch, height: form.height / pitch, angle: 0, flat: true };
		if (entry.mount === "flag") return { x: spot.tips[0][0], y: spot.tips[0][1], width: 1, height: 1, angle: 0, flat: true };
		if (entry.mount === "rigid") {
			// The body's middle from pin 1 (centers), turned with the part.
			let [right, down] = this.#center(entry);
			[right, down] = Packages.turned(right, down, spot.rotation);
			return { x: spot.x + right, y: spot.y + down, width: form.width / pitch, height: form.height / pitch, angle: spot.rotation * Math.PI / 2, flat: true };
		}
		const [from, to] = spot.tips;
		const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
		const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
		const axial = entry.kind === "resistor" || entry.kind === "glass_diode" || entry.kind === "plastic_diode";
		if (axial && !Packages.lies_flat(part, distance)) return { x: from[0], y: from[1], width: form.diameter / pitch, height: form.diameter / pitch, angle: angle, flat: false };
		return { x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, width: form.length / pitch, height: form.diameter / pitch, angle: angle, flat: true };
	}

	// The area a part's body covers on the plane: { left, top, right, bottom }.
	static body_box(part, spot) {
		const body = this.body(part, spot);
		const across = (Math.abs(Math.cos(body.angle)) * body.width + Math.abs(Math.sin(body.angle)) * body.height) / 2;
		const down = (Math.abs(Math.sin(body.angle)) * body.width + Math.abs(Math.cos(body.angle)) * body.height) / 2;
		return { left: body.x - across, top: body.y - down, right: body.x + across, bottom: body.y + down };
	}

	// The same with its leads.
	static bounds(part, spot) {
		const box = this.body_box(part, spot);
		for (const [x, y] of spot.tips) {
			box.left = Math.min(box.left, x);
			box.top = Math.min(box.top, y);
			box.right = Math.max(box.right, x);
			box.bottom = Math.max(box.bottom, y);
		}
		return box;
	}

	// Where each wire of a box leaves it, [[x, y]]: a battery's at its ends, any other's on the side toward its tips.
	static roots(part, spot) {
		const entry = Packages.of(part);
		const form = Packages.form(part);
		const width = form.width / Packages.pitch;
		const height = form.height / Packages.pitch;
		if (entry.look === "nine") return [[spot.x + width, spot.y + height / 2 - 2.5], [spot.x + width, spot.y + height / 2 + 2.5]];
		if (entry.kind === "battery") return [[spot.x + width, spot.y + height / 2], [spot.x, spot.y + height / 2]];
		let middle = 0;
		for (let lead = 0; lead < spot.tips.length; lead++) middle += spot.loose[lead] ? 0 : (spot.tips[lead][1] - spot.y - height / 2) / spot.tips.length;
		const y = middle > 0 ? spot.y + height : spot.y;
		const roots = [];
		for (let lead = 0; lead < spot.tips.length; lead++) roots.push([spot.x + width * (lead + 1) / (spot.tips.length + 1), y]);
		return roots;
	}

	/*
		Every lead of the breadboard view and every end of its jumpers: { leads, jumpers }. A lead: { part, lead, terminal, at, hole, spot },
		terminal null for a pin that is connected to nothing, hole null when it is in none. A jumper: { jumper, holes }, the holes of its two ends or null.
	*/
	static contacts(document, spots) {
		const leads = [];
		for (const part of document.parts) {
			const spot = spots.get(part.id);
			if (!spot) continue;
			const terminals = Packages.of(part).leads;
			for (let lead = 0; lead < terminals.length; lead++) {
				const at = spot.tips[lead];
				const hole = spot.placed && !spot.loose[lead] ? this.hole_at(document, at[0], at[1]) : null;
				leads.push({ part: part, lead: lead, terminal: terminals[lead], at: at, hole: hole, spot: spot });
			}
		}
		const jumpers = [];
		for (const jumper of document.jumpers) jumpers.push({ jumper: jumper, holes: [this.hole_at(document, jumper.from[0], jumper.from[1]), this.hole_at(document, jumper.to[0], jumper.to[1])] });
		return { leads: leads, jumpers: jumpers };
	}

	/*
		What both views join (see the header), from the schematic's connections (Circuit.connections): {
		find(key): the net of a point of the schematic, a root that both views' connections share;
		net(node): the net of a node of the breadboard;
		piece(node): the breadboard's own piece of its net, a root that only its strips, jumpers and packages share;
		spots, leads, jumpers: spots and contacts;
		segments: the breadboard's conductors for Circuit.flows, [{ id, lead, a, b, from, to, holes }]: each lead in its hole, from its
		terminal's node to its strip's, and each jumper, from strip to strip, lead null; holes, those it is in, null for an end in none;
		terminals: [{ part, index, key }], each terminal's node on the breadboard;
		ground: { node, at }, the one point of the breadboard that is held at 0 V, or null: the first ground flag, or else the first lead that a ground symbol of the schematic is on;
		missing, drawn_missing: the dashed lines of the breadboard and of the schematic, [{ net, a, b, from, to }], a and b nodes of the
		breadboard or points of the schematic;
		lines: how the breadboard's are drawn, [{ net, name, paths, dots, rooms }] as Tray.lines has them; ways: the way of each jumper, Map(id -> [[x, y]]) as Ways.jumpers has it; both worked out when they are first asked for;
		tray: the tray, or null when no part waits
		}. The breadboard's nodes: "pin:R1:0", a part's terminal; "strip:BB1:u12"; "end:J1:0", a jumper's end in no hole.
		before: while something is dragged, the wiring there was, or null: what waits and what is laid stays where it lay, and a line or a jumper to what is dragged goes straight to it.
	*/
	static wiring(document, drawn, before = null) {
		const { spots, waiting } = this.#placed(document);
		const { leads: placed, jumpers } = this.contacts(document, spots);
		const moved = before ? this.#moved(document, spots, before) : new Set();
		const nets = this.sets();
		const wired = this.sets();
		const segments = [];
		const terminals = [];
		// The points a dashed line can end on, on the boards: every lead's tip and every jumper's end, each with the node that is there.
		const points = [];
		const pins = new Set();
		for (const part of document.parts) {
			if (!spots.has(part.id) && Parts.types[part.type].marker) continue;
			for (const terminal of Packages.of(part).leads) {
				const pin = "pin:" + part.id + ':' + terminal;
				if (terminal === null || pins.has(pin)) continue;
				pins.add(pin);
				terminals.push({ part: part, index: terminal, key: pin });
			}
		}
		for (const lead of placed) {
			if (lead.terminal === null) continue;
			const pin = "pin:" + lead.part.id + ':' + lead.terminal;
			if (!lead.hole) {
				points.push({ node: pin, at: lead.at, moved: moved.has(lead.part.id) });
				continue;
			}
			const strip = "strip:" + lead.hole.strip;
			nets.join(pin, strip);
			wired.join(pin, strip);
			segments.push({ id: lead.part.id, lead: lead.lead, a: pin, b: strip, from: lead.at, to: lead.at, holes: [lead.hole] });
			points.push({ node: strip, at: lead.at, moved: moved.has(lead.part.id) });
		}
		for (const { jumper, holes } of jumpers) {
			const ends = [jumper.from, jumper.to];
			const nodes = [];
			for (let end = 0; end < 2; end++) nodes.push(holes[end] ? "strip:" + holes[end].strip : "end:" + jumper.id + ':' + end);
			nets.join(nodes[0], nodes[1]);
			wired.join(nodes[0], nodes[1]);
			segments.push({ id: jumper.id, lead: null, a: nodes[0], b: nodes[1], from: jumper.from, to: jumper.to, holes: holes });
			for (let end = 0; end < 2; end++) points.push({ node: nodes[end], at: ends[end], moved: moved.has(jumper.id) });
		}
		// The schematic's connections join the nets too: each terminal's point there to its node here.
		for (const terminal of drawn.terminals) {
			const pin = "pin:" + terminal.part.id + ':' + terminal.index;
			if (pins.has(pin)) nets.join(drawn.find(terminal.key), pin);
		}
		// Every ground symbol is node 0, so for the dashed lines their nets are one, and in the schematic they join as they do in the netlist.
		const grounds = new Set();
		const drawn_grounds = new Set();
		for (const terminal of drawn.terminals) {
			if (terminal.part.type !== "ground") continue;
			drawn_grounds.add(drawn.find(terminal.key));
			grounds.add(nets.find(drawn.find(terminal.key)));
		}
		const net = (root) => grounds.has(nets.find(root)) ? "ground" : nets.find(root);
		let ways = null;
		const ways_of = () => ways ||= before ? this.#kept_ways(document, before) : Ways.jumpers(document, spots);
		const { missing, tray, lay } = this.#lines(document, drawn, { points: points, net: net, piece: (node) => wired.find(node), waiting: waiting, spots: spots, moved: moved, area: this.#area(document, spots), before: before, ways_of: ways_of });
		for (const part of waiting) spots.set(part.id, tray.spots.get(part.id));
		const { leads } = this.contacts(document, spots);
		const drawn_points = [];
		for (const [key, at] of drawn.points) drawn_points.push({ node: key, at: at });
		const drawn_missing = this.#dashed(drawn_points, (point) => net(drawn.find(point.node)), (point) => drawn_grounds.has(drawn.find(point.node)) ? "ground" : drawn.find(point.node));
		let lines = null;
		return {
			find: (key) => nets.find(drawn.find(key)),
			net: (node) => nets.find(node),
			piece: (node) => wired.find(node),
			spots: spots, leads: leads, jumpers: jumpers, segments: segments, terminals: terminals, ground: this.#ground(leads, drawn, pins), missing: missing, drawn_missing: drawn_missing, tray: tray,
			// Worked out when the view asks for them first, as nothing else needs them.
			get lines() {
				return lines ||= lay();
			},
			get ways() {
				return ways_of();
			}
		};
	}

	/*
		What is wrong on the breadboard whatever the circuit does (roadmap step 5.3): [{ kind, message, elements, places }],
		elements the ids of the parts and jumpers it concerns, places the points to mark. Nothing is changed for it: a lead in
		no hole is not connected, two leads in one hole touch, and a strip joins whatever is in it. kind: "missed", a lead or
		a jumper's end in no hole; "shared", more than one in a hole; "joined", two leads of a part in one strip; "reach", leads too
		short for their holes; "split", the two halves of a split rail in use and not joined. wiring: wiring's result.
	*/
	static mistakes(document, wiring) {
		const mistakes = [];
		const users = new Map();
		const use = (hole, x, y, id, text) => {
			const key = Circuit.key(x, y);
			if (!users.has(key)) users.set(key, { hole: hole, at: [x, y], ids: [], texts: [] });
			users.get(key).ids.push(id);
			users.get(key).texts.push(text);
		};
		// The strips of each part's leads, and who is on each strip, for the messages below.
		const strips = new Map();
		const on_strip = new Map();
		const missed = new Map();
		for (const lead of wiring.leads) {
			if (!lead.spot.placed || lead.spot.loose[lead.lead]) continue;
			const name = Packages.lead_name(lead.part, lead.lead);
			if (!lead.hole) {
				if (!missed.has(lead.part.id)) missed.set(lead.part.id, { names: [], places: [] });
				missed.get(lead.part.id).names.push(name);
				missed.get(lead.part.id).places.push(lead.at);
				continue;
			}
			const text = Packages.of(lead.part).mount === "flag" ? null : lead.part.id + "'s " + name;
			if (text) use(lead.hole, lead.at[0], lead.at[1], lead.part.id, text);
			if (text && !on_strip.has(lead.hole.strip)) on_strip.set(lead.hole.strip, { text: text, id: lead.part.id });
			if (lead.terminal === null) continue;
			if (!strips.has(lead.part.id)) strips.set(lead.part.id, []);
			strips.get(lead.part.id).push(lead);
		}
		for (const [id, entry] of missed)
			mistakes.push({ kind: "missed", message: id + "'s " + this.#listed(entry.names) + (entry.names.length === 1 ? " is in no hole, so it is" : " are in no hole, so they are") + " not connected.", elements: [id], places: entry.places });
		for (const { jumper, holes } of wiring.jumpers) {
			const ends = [jumper.from, jumper.to];
			const out = [];
			for (let end = 0; end < 2; end++) {
				if (!holes[end]) {
					out.push(ends[end]);
					continue;
				}
				use(holes[end], ends[end][0], ends[end][1], jumper.id, "an end of " + jumper.id);
				if (!on_strip.has(holes[end].strip)) on_strip.set(holes[end].strip, { text: "an end of " + jumper.id, id: jumper.id });
			}
			if (out.length) mistakes.push({ kind: "missed", message: (out.length === 1 ? "One end of " + jumper.id + " is" : "Both ends of " + jumper.id + " are") + " in no hole, so it joins nothing.", elements: [jumper.id], places: out });
		}
		for (const { hole, at, ids, texts } of users.values()) {
			if (texts.length < 2) continue;
			mistakes.push({ kind: "shared", message: (texts.length === 2 ? "Two" : texts.length) + " leads are in one hole, " + this.hole_text(document, hole) + ": " + this.#listed(texts) + ". They touch there, so they are joined, but the spring under a hole grips one lead: use another hole of the same strip.", elements: ids, places: [at] });
		}
		for (const [id, leads] of strips) {
			const pairs = [];
			for (let first = 0; first < leads.length; first++)
				for (let second = first + 1; second < leads.length; second++)
					if (leads[first].hole.strip === leads[second].hole.strip && leads[first].terminal !== leads[second].terminal) pairs.push([leads[first], leads[second]]);
			if (!pairs.length) continue;
			const part = pairs[0][0].part;
			const chip = Packages.of(part).kind === "dip" || Packages.of(part).kind === "relay";
			const names = [Packages.lead_name(part, pairs[0][0].lead), Packages.lead_name(part, pairs[0][1].lead)];
			let message = id + "'s " + this.#listed(names) + " are in one strip, " + this.strip_text(document, pairs[0][0].hole.strip) + ", which joins them";
			if (pairs.length > 1) message += ", and " + (pairs.length === 2 ? "so is another pair" : "so are " + (pairs.length - 1) + " more pairs") + " of its pins";
			message += chip ? ". A chip goes across the channel, so that each pin has a strip of its own." : ". Put them in different strips.";
			mistakes.push({ kind: "joined", message: message, elements: [id], places: [pairs[0][0].at, pairs[0][1].at] });
		}
		for (const part of document.parts) {
			const spot = wiring.spots.get(part.id);
			if (!spot || !spot.placed || Packages.of(part).mount !== "bent") continue;
			const reach = Packages.form(part).reach;
			const distance = Math.hypot(spot.tips[1][0] - spot.tips[0][0], spot.tips[1][1] - spot.tips[0][1]) * Packages.pitch;
			if (reach === null || distance <= reach) continue;
			mistakes.push({ kind: "reach", message: part.id + "'s holes are " + distance.toFixed(1) + " mm apart, but with its body and both leads stretched it reaches " + reach.toFixed(1) + " mm. Move them closer, or add a jumper.", elements: [part.id], places: spot.tips });
		}
		for (const board of document.boards) {
			const type = this.type(board);
			if (type.split === null) continue;
			for (const rail of type.rails) {
				const halves = [board.id + ':' + rail.side + rail.sign + '1', board.id + ':' + rail.side + rail.sign + '2'];
				const [left, right] = [on_strip.get(halves[0]), on_strip.get(halves[1])];
				if (!left || !right || wiring.piece("strip:" + halves[0]) === wiring.piece("strip:" + halves[1])) continue;
				mistakes.push({ kind: "split", message: "The two halves of " + this.strip_text(document, halves[0]).replace("the left half of ", '') + " are not joined: this board's rails are split in the middle. " + this.#capital(left.text) + " is on the left half and " + right.text + " on the right one. A jumper across the gap makes them one.", elements: left.id === right.id ? [left.id] : [left.id, right.id], places: [] });
			}
		}
		return mistakes;
	}

	/*
		The wiring that is longer than a tenth of the shortest wave on it (see the header), the worst of it for its signal first: [{ from, to, length, limit, edge, frequency, elements, digital }]. from: { part, id }, what drives it; to:
		the id of the part, or of the jumper with an open end, that is farthest from it along strips and jumpers; length, what the wiring has at least, as it goes level and upright from hole to hole (Ways.js), and limit in meters; edge, in seconds, null for a sine; frequency, the highest that matters;
		elements, the ids of both and of the jumpers between them; digital, whether a logic chip drives it. One for each piece of a net. wiring: wiring's result.
	*/
	static long(document, wiring) {
		const found = [];
		const drivers = this.#drivers(document, wiring);
		if (!drivers.size) return found;
		const { starts, lengths } = this.#ways(wiring, drivers);
		for (const [piece, list] of drivers) {
			let worst = null;
			for (const { lead, signal } of list) {
				const frequency = signal.edge ? 1 / signal.edge : signal.frequency;
				const limit = Physics.speed_of_light / frequency / 10;
				// All of the piece's metal end to end is no longer than that, so no way along it is.
				if (lengths.get(piece) <= limit) continue;
				const way = this.#farthest(starts.get(lead));
				if (way.length <= limit || (worst && way.length / limit <= worst.length / worst.limit)) continue;
				worst = { from: { part: lead.part, id: lead.part.id }, to: way.id, length: way.length, limit: limit, edge: signal.edge || null, frequency: frequency, elements: Array.from(new Set([lead.part.id, ...way.jumpers, way.id])), digital: Boolean(Parts.types[lead.part.type].block) };
			}
			if (worst) found.push(worst);
		}
		return found.sort((a, b) => b.length / b.limit - a.length / a.limit);
	}

	// What the page says of such wiring (long): { message, elements, digital }, of the worst of it, or null when there is none. digital: whether only logic drives any of it.
	static long_note(list) {
		if (!list.length) return null;
		const [{ from, to, length, edge, frequency, elements }] = list;
		const waves = " with waves of at most " + Units.format(Physics.speed_of_light / frequency, "meter", 2);
		let message = "The wiring from " + from.id + " to " + to + " is at least " + Units.format(length, "meter", 3) + " long. ";
		message += edge ? from.id + "'s edges take " + Units.format(edge, "second", 2) + ": up to " + Units.format(frequency, "hertz", 2) + " matters in them," + waves : from.id + " gives " + Units.format(frequency, "hertz", 3) + ',' + waves;
		message += ". Wiring of more than a tenth of that is no plain wire: what reaches its end comes back, and it may ring. The simulation takes a net as one point, so it shows none of that.";
		if (list.length > 1) message += " The same holds for " + (list.length === 2 ? "one more net." : (list.length - 1) + " more nets.");
		message += " What helps: shorter wiring, or a resistor in series right at " + from.id + ". A transmission line in its place shows what it does.";
		let digital = true;
		for (const item of list) digital = digital && item.digital;
		return { message: message, elements: elements, digital: digital };
	}

	/*
		The currents in the breadboard's leads and jumpers, Map(index of a segment of the wiring -> { current, determined })
		as Circuit.flows gives them, from a segment's a to its b. With parasitics on they are its contacts' own, so even
		two jumpers side by side have theirs. bench: compile's; measure(id): an element's reading.
	*/
	static flows(bench, readings, measure) {
		const flows = Circuit.flows(bench, readings);
		if (!bench.contacts) return flows;
		for (const [index, ids] of bench.contacts) {
			// The last contact leads from the lead, or from the jumper's wire, into the strip at b.
			const measured = ids.length ? measure(ids[ids.length - 1]) : null;
			if (measured) flows.set(index, { current: measured.current, determined: true });
		}
		return flows;
	}

	/*
		What the circuit does to the breadboard now (roadmap step 5.3), in the shape of mistakes: contacts that carry more than the board's rated
		current ("current"), those of one part or jumper together, and strips further apart in voltage than its rated voltage ("voltage"); each with a key,
		which stays the same as the circuit runs, and its value, in amperes or volts, the largest. bench: compile's. flows: flows' for it; voltage: a node's. A board whose maker gives no rating is not checked.
	*/
	static overloads(document, bench, flows, voltage) {
		const issues = [];
		const crowded = new Map();
		const ranges = new Map();
		for (let index = 0; index < bench.segments.length; index++) {
			const segment = bench.segments[index];
			const flow = flows.get(index);
			for (const hole of segment.holes) {
				if (!hole) continue;
				const type = this.type(hole.board);
				const node = bench.node_of.get(segment.lead === null && hole === segment.holes[0] ? segment.a : segment.b);
				if (type.voltage !== null && node >= 0) {
					const now = voltage(node);
					if (!ranges.has(hole.board.id)) ranges.set(hole.board.id, { type: type, low: { value: now, hole: hole, id: segment.id }, high: { value: now, hole: hole, id: segment.id } });
					const range = ranges.get(hole.board.id);
					if (now < range.low.value) range.low = { value: now, hole: hole, id: segment.id };
					if (now > range.high.value) range.high = { value: now, hole: hole, id: segment.id };
				}
				if (type.current === null || !flow || !flow.determined || Math.abs(flow.current) <= type.current) continue;
				if (!crowded.has(segment.id)) crowded.set(segment.id, { type: type, value: 0, lead: segment.lead === null ? '' : "'s " + this.#lead_of(document, segment), names: [], places: [] });
				const contacts = crowded.get(segment.id);
				if (type.current < contacts.type.current) contacts.type = type;
				contacts.value = Math.max(contacts.value, Math.abs(flow.current));
				contacts.names.push(this.hole_label(document, hole));
				contacts.places.push([hole.x, hole.y]);
			}
		}
		for (const [id, { type, value, lead, names, places }] of crowded)
			issues.push({ kind: "current", key: id, value: value, message: id + (names.length > 1 ? '' : lead) + " carries " + Units.format(value, "ampere", 3) + " through the contact" + (names.length > 1 ? 's' : '') + " at " + this.#listed(names) + ", more than the " + Units.format(type.current, "ampere", 3) + " a " + type.label.split(',')[0] + " is rated for. A real contact would overheat.", elements: [id], places: places });
		for (const [id, { type, low, high }] of ranges) {
			if (high.value - low.value <= type.voltage) continue;
			issues.push({ kind: "voltage", key: id + " voltage", value: high.value - low.value, message: id + "'s strips are " + Units.format(high.value - low.value, "volt", 3) + " apart, from " + this.hole_text(document, low.hole) + " to " + this.hole_text(document, high.hole) + ", more than the " + Units.format(type.voltage, "volt", 3) + " a " + type.label.split(',')[0] + " is rated for.", elements: low.id === high.id ? [low.id] : [low.id, high.id], places: [[low.hole.x, low.hole.y], [high.hole.x, high.hole.y]] });
		}
		return issues;
	}

	/*
		The breadboard's parasitics (see the header), for Circuit.compile: {
		pin(part id, terminal), node(a node of the breadboard), point(a point of the schematic): the root of the node behind
		the contacts that it is, null for a point that is on no part;
		ground: the root that is held at 0 V, or null;
		elements(live, number): { elements, of }, the netlist's elements for them, given whether a node of the breadboard is on a net of the netlist
		and the number of a root; of, Map(index of a segment of the wiring -> the ids of its contacts' elements, a jumper's in the order of its ends)
		}. drawn: Circuit.connections'; wiring: wiring's.
	*/
	static parasitic(document, drawn, wiring, insides = null) {
		const sets = this.sets();
		// Where a spring is met: a strip of five holes is one point, a rail one for each column that something is in.
		const met = (hole) => "strip:" + hole.strip + (hole.row.length > 1 ? '@' + hole.column : '');
		const rails = new Map();
		const first_met = new Map();
		for (const segment of wiring.segments) {
			for (const hole of segment.holes) {
				if (!hole) continue;
				if (!first_met.has("strip:" + hole.strip)) first_met.set("strip:" + hole.strip, met(hole));
				if (hole.row.length === 1) continue;
				if (!rails.has(hole.strip)) rails.set(hole.strip, new Set());
				rails.get(hole.strip).add(hole.column);
			}
		}
		const node = (name) => {
			if (first_met.has(name)) return first_met.get(name);
			return name.startsWith("end:") ? "wire:" + name.split(':')[1] : name;
		};
		const end = (name, at) => name.startsWith("strip:") ? met(this.hole_at(document, at[0], at[1])) : node(name);
		// A flag is a mark, not a thing with a lead: it is on its strip itself, with no contact.
		const flags = new Set();
		for (const lead of wiring.leads) {
			if (!lead.hole || Packages.of(lead.part).mount !== "flag") continue;
			flags.add(lead.part.id);
			sets.join("pin:" + lead.part.id + ':' + lead.terminal, met(lead.hole));
		}
		// The connections the breadboard has not got are ideal, along their dashed lines.
		for (const line of wiring.missing) sets.join(end(line.a, line.from), end(line.b, line.to));
		// A schematic point's part: the first lead on that very point, or else the first on its wires.
		const at_point = new Map();
		const at_group = new Map();
		for (const terminal of drawn.terminals) {
			// What is inside a block (roadmap step 6.1) is on no breadboard: its instance is, and leads there.
			if (Parts.types[terminal.part.type].marker || !wiring.spots.has(terminal.part.id)) continue;
			const pin = "pin:" + terminal.part.id + ':' + terminal.index;
			if (!at_point.has(terminal.key)) at_point.set(terminal.key, pin);
			if (!at_group.has(drawn.find(terminal.key))) at_group.set(drawn.find(terminal.key), pin);
		}
		if (insides) {
			for (const [a, b] of insides.joins) sets.join(a, b);
			for (const [inner, name] of insides.nets) {
				const pin = at_group.get(drawn.find(name));
				if (pin) sets.join(inner, pin);
			}
			if (wiring.ground) sets.join("ground", end(wiring.ground.node, wiring.ground.at));
		}
		return {
			pin: (id, terminal) => sets.find("pin:" + id + ':' + terminal),
			node: (name) => sets.find(node(name)),
			point: (key) => {
				const pin = at_point.get(key) || at_group.get(drawn.find(key));
				return pin ? sets.find(pin) : null;
			},
			ground: wiring.ground ? sets.find(end(wiring.ground.node, wiring.ground.at)) : insides ? sets.find("ground") : null,
			elements: (live, number) => {
				const elements = [];
				const of = new Map();
				const resistor = (id, a, b, resistance) => elements.push({ id: id, kind: "resistor", nodes: [number(sets.find(a)), number(sets.find(b))], resistance: resistance, tc1: 0, tc2: 0, parasitic: true });
				for (let index = 0; index < wiring.segments.length; index++) {
					const segment = wiring.segments[index];
					if (!live(segment.b) || flags.has(segment.id)) continue;
					const ids = [];
					for (let at = 0; at < segment.holes.length; at++) {
						if (!segment.holes[at]) continue;
						const id = "contact:" + segment.id + ':' + (segment.lead === null ? at : segment.lead);
						ids.push(id);
						// From the lead into the strip; at a jumper's second end from its wire into the strip too.
						resistor(id, segment.lead === null ? "wire:" + segment.id : segment.a, met(segment.holes[at]), this.parasitics.contact);
					}
					of.set(index, ids);
				}
				for (const [strip, used] of rails) {
					if (!live("strip:" + strip)) continue;
					const columns = Array.from(used).sort((a, b) => a - b);
					for (let index = 1; index < columns.length; index++)
						resistor("rail:" + strip + ':' + columns[index - 1] + ':' + columns[index], "strip:" + strip + '@' + columns[index - 1], "strip:" + strip + '@' + columns[index], this.parasitics.rail * (columns[index] - columns[index - 1]) * Packages.pitch * 1e-3);
				}
				for (const { id, a, b, capacitance } of this.#strip_capacitances(document, wiring, live, (strip) => sets.find(strip)))
					elements.push({ id: id, kind: "capacitor", nodes: [number(a), number(b)], capacitance: capacitance, parasitic: true });
				return { elements: elements, of: of };
			}
		};
	}

	// How a part's leads fit a board's holes: a sentence when they are thicker than its holes are made for, else null. Only where both makers give the numbers.
	static fit(document, part) {
		if (!part.place) return null;
		const lead = Packages.form(part).lead;
		if (!lead) return null;
		for (const [x, y] of this.spot(part).tips) {
			const hole = this.hole_at(document, x, y);
			if (!hole) continue;
			const type = this.type(hole.board);
			if (!type.wire || lead[1] <= type.wire[1]) return null;
			return "Its leads are " + (lead[0] === lead[1] ? lead[1] : lead[0] + " to " + lead[1]) + " mm thick, more than the " + type.wire[1] + " mm the holes of a " + type.label.split(',')[0] + " are made for: they can stretch its springs.";
		}
		return null;
	}

	// A union-find over names: { find, join }, a name joined to nothing its own root.
	static sets() {
		const parents = new Map();
		const find = (name) => {
			let root = name;
			while (parents.has(root)) root = parents.get(root);
			while (parents.has(name)) {
				const next = parents.get(name);
				if (next === root) break;
				parents.set(name, root);
				name = next;
			}
			return root;
		};
		const join = (a, b) => {
			const root_a = find(a);
			const root_b = find(b);
			if (root_a !== root_b) parents.set(root_a, root_b);
		};
		return { find: find, join: join };
	}


	/////////// Helpers

	/*
		The capacitances between the strips in use (see "Parasitics" in the header): [{ id, a, b, capacitance }], a and b the roots of two
		nodes. Each pair of neighbours on one side of a board has parasitics.strips; then every strip that is on no net of the netlist is
		eliminated: with capacitances C1 … Cn to its neighbours it leaves Ci Cj / (C1 + … + Cn) between each two of them. Strips of one net have none between them.
	*/
	static #strip_capacitances(document, wiring, live, root) {
		const links = new Map();
		const net_of = new Map();
		const labels = new Map();
		const floating = new Set();
		const link = (a, b, capacitance) => {
			for (const [from, to] of [[a, b], [b, a]]) {
				if (!links.has(from)) links.set(from, new Map());
				links.get(from).set(to, (links.get(from).get(to) || 0) + capacitance);
			}
		};
		for (const board of document.boards) {
			for (const half of ['u', 'l']) {
				let before = null;
				for (let column = 1; column <= this.type(board).columns; column++) {
					const strip = "strip:" + board.id + ':' + half + column;
					const net = wiring.net(strip);
					const name = live(strip) ? root(strip) : "floating:" + net;
					if (live(strip) && !labels.has(name)) labels.set(name, board.id + ':' + half + column);
					if (!live(strip)) floating.add(name);
					net_of.set(name, net);
					if (before !== null && net_of.get(before) !== net) link(before, name, this.parasitics.strips);
					before = name;
				}
			}
		}
		for (const name of floating) {
			const around = links.get(name);
			if (!around) continue;
			let total = 0;
			for (const capacitance of around.values()) total += capacitance;
			const neighbors = Array.from(around.keys());
			for (const other of neighbors) links.get(other).delete(name);
			for (let first = 0; first < neighbors.length; first++)
				for (let second = first + 1; second < neighbors.length; second++)
					link(neighbors[first], neighbors[second], around.get(neighbors[first]) * around.get(neighbors[second]) / total);
			links.delete(name);
		}
		const found = [];
		const seen = new Set();
		for (const [a, around] of links) {
			seen.add(a);
			for (const [b, capacitance] of around)
				if (!seen.has(b) && net_of.get(a) !== net_of.get(b)) found.push({ id: "strips:" + labels.get(a) + '|' + labels.get(b), a: a, b: b, capacitance: capacitance });
		}
		return found;
	}

	// The breadboard's reference (see wiring's ground).
	static #ground(leads, drawn, pins) {
		for (const lead of leads)
			if (lead.part.type === "ground") return { node: lead.hole ? "strip:" + lead.hole.strip : "pin:" + lead.part.id + ":0", at: lead.at };
		for (const terminal of drawn.terminals) {
			if (terminal.part.type !== "ground") continue;
			for (const other of drawn.terminals) {
				const pin = "pin:" + other.part.id + ':' + other.index;
				if (Parts.types[other.part.type].marker || !pins.has(pin) || drawn.find(other.key) !== drawn.find(terminal.key)) continue;
				for (const lead of leads)
					if (lead.part === other.part && lead.terminal === other.index) return { node: pin, at: lead.at };
			}
		}
		return null;
	}

	static #lead_of(document, segment) {
		for (const part of document.parts)
			if (part.id === segment.id) return Packages.lead_name(part, segment.lead);
		return "lead";
	}

	// What drives each piece of a net with a signal of its own (long): Map(piece -> [{ lead, signal }]), signal one of Parts.signals. Ground is no signal.
	static #drivers(document, wiring) {
		const grounds = new Set();
		for (const part of document.parts) {
			if (part.type !== "ground") continue;
			const [x, y] = Parts.terminals(part)[0];
			grounds.add(wiring.find(Circuit.key(x, y)));
		}
		const signals = new Map();
		const drivers = new Map();
		for (const lead of wiring.leads) {
			if (lead.terminal === null || !lead.hole) continue;
			if (!signals.has(lead.part)) signals.set(lead.part, Parts.signals(lead.part));
			for (const signal of signals.get(lead.part)) {
				if (signal.terminal !== lead.terminal || grounds.has(wiring.net("strip:" + lead.hole.strip))) continue;
				const piece = wiring.piece("strip:" + lead.hole.strip);
				if (!drivers.has(piece)) drivers.set(piece, []);
				drivers.get(piece).push({ lead: lead, signal: signal });
			}
		}
		return drivers;
	}

	/*
		The used holes of some pieces of nets (the keys of drivers) as a graph, along each strip from one to the next and along each jumper: { starts, lengths }: starts, Map(lead -> its place { at, id, jumper, links }), jumper whether it is a
		jumper's end, links [{ to, length, jumper }] with jumper null along a strip; lengths, Map(piece -> all of its links' lengths together). Lengths in meters.
	*/
	static #ways(wiring, drivers) {
		const strips = new Map();
		const starts = new Map();
		const lengths = new Map();
		const put = (hole, at, id, jumper) => {
			const place = { at: at, id: id, jumper: jumper, links: [] };
			if (!strips.has(hole.strip)) strips.set(hole.strip, []);
			strips.get(hole.strip).push(place);
			return place;
		};
		const join = (piece, from, to, jumper) => {
			const length = (Math.abs(to.at[0] - from.at[0]) + Math.abs(to.at[1] - from.at[1])) * Packages.pitch * 1e-3;
			from.links.push({ to: to, length: length, jumper: jumper });
			to.links.push({ to: from, length: length, jumper: jumper });
			lengths.set(piece, (lengths.get(piece) || 0) + length);
		};
		for (const lead of wiring.leads)
			if (lead.terminal !== null && lead.hole && drivers.has(wiring.piece("strip:" + lead.hole.strip))) starts.set(lead, put(lead.hole, lead.at, lead.part.id, false));
		for (const { jumper, holes } of wiring.jumpers) {
			if (!holes[0] || !holes[1]) continue;
			const piece = wiring.piece("strip:" + holes[0].strip);
			if (drivers.has(piece)) join(piece, put(holes[0], jumper.from, jumper.id, true), put(holes[1], jumper.to, jumper.id, true), jumper.id);
		}
		for (const [strip, places] of strips) {
			places.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
			for (let index = 1; index < places.length; index++) join(wiring.piece("strip:" + strip), places[index - 1], places[index], null);
		}
		return { starts: starts, lengths: lengths };
	}

	// The end that is farthest from a place along such a graph (#ways), by the shortest way there (E. W. Dijkstra, A note on two problems in connexion with graphs, Numerische Mathematik 1, 1959): { id, length, jumpers }.
	static #farthest(start) {
		const reached = new Map([[start, { length: 0, before: null, jumper: null }]]);
		const open = new Set([start]);
		let last = start;
		while (open.size) {
			let nearest = null;
			for (const place of open)
				if (nearest === null || reached.get(place).length < reached.get(nearest).length) nearest = place;
			open.delete(nearest);
			// They are settled from the nearest on, so the last end is the farthest. A jumper's end is one where nothing else is in its strip.
			if (!nearest.jumper || nearest.links.length === 1) last = nearest;
			for (const { to, length, jumper } of nearest.links) {
				const total = reached.get(nearest).length + length;
				if (reached.has(to) && reached.get(to).length <= total) continue;
				reached.set(to, { length: total, before: nearest, jumper: jumper });
				open.add(to);
			}
		}
		const jumpers = [];
		for (let place = last; place; place = reached.get(place).before)
			if (reached.get(place).jumper) jumpers.unshift(reached.get(place).jumper);
		return { id: last.id, length: reached.get(last).length, jumpers: jumpers };
	}

	// Items in a sentence: "A", "A and B", "A, B and C".
	static #listed(items) {
		return items.length < 2 ? items.join('') : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
	}

	static #capital(text) {
		return text[0].toUpperCase() + text.slice(1);
	}

	// Rows j to a from a board's y of row j: five, the channel two rows wide, and five more.
	static #rows(top) {
		const rows = [];
		for (let index = 0; index < 10; index++) rows.push({ letter: "jihgfedcba"[index], y: top + index + (index < 5 ? 0 : 2), half: index < 5 ? 'u' : 'l' });
		return rows;
	}

	// The four rails, − outside + at the top and + outside − at the bottom, from the y of the lower pair.
	static #rails(bottom) {
		return [{ y: 0, sign: '-', side: "top" }, { y: 1, sign: '+', side: "top" }, { y: bottom, sign: '-', side: "bottom" }, { y: bottom + 1, sign: '+', side: "bottom" }];
	}

	// The groups of five rail holes from a first column, with a column free between them.
	static #groups(first, count) {
		const groups = [];
		for (let index = 0; index < count; index++) groups.push([first + index * 6, first + index * 6 + 4]);
		return groups;
	}

	static #last_row(type) {
		return type.rails.length ? type.rails[type.rails.length - 1].y : type.rows[type.rows.length - 1].y;
	}

	static #map(key) {
		if (this.#maps.has(key)) return this.#maps.get(key);
		const type = this.types[key];
		const map = { list: [], at: new Map(), named: new Map() };
		const add = (column, y, row, strip, name) => {
			const hole = { x: column - 1, y: y, column: column, row: row, strip: strip, name: name };
			map.list.push(hole);
			map.at.set(Circuit.key(hole.x, hole.y), hole);
			map.named.set(name, hole);
		};
		for (const rail of type.rails) {
			const name = rail.side + rail.sign;
			for (const [first, last] of type.rail_groups)
				for (let column = first; column <= last; column++) add(column, rail.y, name, name + (type.split === null ? '' : column < type.split ? '1' : '2'), name + ' ' + column);
		}
		for (const row of type.rows)
			for (let column = 1; column <= type.columns; column++) add(column, row.y, row.letter, row.half + column, row.letter + column);
		this.#maps.set(key, map);
		return map;
	}

	// The middle of a rigid package's body from its pin 1, unrotated, in holes: the TO-92's and the TO-220's lie off their pins' row (KiCad's outlines of the packages), the others are centered over their pins.
	static #center(entry) {
		if (entry.kind === "to_92") return [1, -0.36 / Packages.pitch];
		if (entry.kind === "to_220") return [1, -0.95 / Packages.pitch];
		let right = 0;
		let down = 0;
		for (const [dx, dy] of entry.offsets) {
			right += dx / entry.offsets.length;
			down += dy / entry.offsets.length;
		}
		if (entry.kind === "relay") return [3.5, -1.5];
		return [right, down];
	}

	// Where the end of a box's lead hangs when it is in no hole: two holes out from the box, at the height of a hole.
	static #hanging(part, x, y, lead) {
		const entry = Packages.of(part);
		const form = Packages.form(part);
		const width = form.width / Packages.pitch;
		const height = form.height / Packages.pitch;
		if (entry.look === "nine") return [x + width + 2, y + Math.round(height / 2 + (lead ? 2.5 : -2.5))];
		if (entry.kind === "battery") return [lead ? x - 2 : x + width + 2, y + Math.round(height / 2)];
		return [x + width * (lead + 1) / (entry.leads.length + 1), y - 2];
	}

	// The parts with a place, as spots, and those that wait for one: { spots: Map(part id -> spot), waiting }.
	static #placed(document) {
		const spots = new Map();
		const waiting = [];
		for (const part of document.parts)
			if (part.place) spots.set(part.id, this.spot(part));
			else if (!Parts.types[part.type].marker) waiting.push(part);
		return { spots: spots, waiting: waiting };
	}

	// The placed parts and the jumpers that are not where they were in a wiring, a Set of ids. spots: the placed ones' now.
	static #moved(document, spots, before) {
		const moved = new Set();
		const where = new Map();
		for (const { id, lead, from, to } of before.segments)
			if (lead === null) where.set(id, JSON.stringify([from, to]));
		for (const { id, from, to } of document.jumpers)
			if (where.get(id) !== JSON.stringify([from, to])) moved.add(id);
		for (const [id, { tips }] of spots)
			if (!before.spots.has(id) || JSON.stringify(before.spots.get(id).tips) !== JSON.stringify(tips)) moved.add(id);
		return moved;
	}

	// The jumpers' ways while something is dragged: each stays as it was in the wiring before, goes along when both of its ends are moved alike, and is straight when only one is.
	static #kept_ways(document, before) {
		const ways = new Map();
		for (const { id, from, to } of document.jumpers) {
			const way = before.ways.get(id) || [from, to];
			const [first, last] = [way[0], way[way.length - 1]];
			const [dx, dy] = [from[0] - first[0], from[1] - first[1]];
			const path = [];
			for (const [x, y] of way) path.push([x + dx, y + dy]);
			ways.set(id, last[0] + dx === to[0] && last[1] + dy === to[1] ? path : [from.slice(), to.slice()]);
		}
		return ways;
	}

	// The area of the boards and everything placed, in whole holes, for the tray to lie under: a BB830's width at least; null when nothing is.
	static #area(document, spots) {
		const area = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		const take = (box) => {
			area.left = Math.min(area.left, box.left);
			area.top = Math.min(area.top, box.top);
			area.right = Math.max(area.right, box.right);
			area.bottom = Math.max(area.bottom, box.bottom);
		};
		for (const board of document.boards) take(this.board_box(board));
		for (const part of document.parts)
			if (spots.has(part.id)) take(this.bounds(part, spots.get(part.id)));
		for (const jumper of document.jumpers) {
			take({ left: jumper.from[0], top: jumper.from[1], right: jumper.from[0], bottom: jumper.from[1] });
			take({ left: jumper.to[0], top: jumper.to[1], right: jumper.to[0], bottom: jumper.to[1] });
		}
		if (area.left === Infinity) return null;
		const left = Math.floor(area.left);
		return { left: left, top: Math.floor(area.top), right: Math.max(Math.ceil(area.right), left + 64), bottom: Math.ceil(area.bottom) };
	}

	/*
		The dashed lines of the breadboard as wiring has them: { missing, tray, lay }, lay() giving its lines. given: { points; net, piece: what names the net of a node, and its piece on the boards; waiting: the parts in the tray; spots; moved: the
		ids of what is dragged; area; before; ways_of: what gives the jumpers' ways }.
		The lane that joins what waits of a net is one piece of it, as far from a point on the boards as the tray is under that.
	*/
	static #lines(document, drawn, { points, net, piece, waiting, spots, moved, area, before, ways_of }) {
		const names = this.#names(document, drawn, net);
		const pin = (part, terminal) => "pin:" + part.id + ':' + terminal;
		// How many pins and points are on each net, and the nets that parts wait on.
		const counts = new Map();
		const tray_nets = new Set();
		for (const { node } of points) counts.set(net(node), (counts.get(net(node)) || 0) + 1);
		for (const part of waiting)
			for (const terminal of new Set(Packages.of(part).leads)) {
				if (terminal === null) continue;
				const name = net(pin(part, terminal));
				counts.set(name, (counts.get(name) || 0) + 1);
				tray_nets.add(name);
			}
		const missing = [];
		// Where a line to a point can end: in the free holes of its strip, as a jumper would. One to something that is dragged goes straight to that instead, and all the others stay as they are.
		const nodes = new Map();
		const dragged = new Set();
		const used = new Set();
		const still = new Map();
		for (const { node, at, moved: with_it } of points) {
			nodes.set(at, node);
			if (with_it) dragged.add(at);
			else used.add(Circuit.key(at[0], at[1]));
		}
		for (const [id, spot] of spots) {
			if (moved.has(id)) continue;
			still.set(id, spot);
			for (const [x, y] of spot.tips) used.add(Circuit.key(x, y));
		}
		const free_of = this.free_holes(document, still, used);
		const free = new Map();
		const places_of = (at) => {
			const node = nodes.get(at);
			if (!node.startsWith("strip:")) return [at];
			if (!free.has(node)) free.set(node, free_of(node.slice(6)));
			return free.get(node).length ? free.get(node) : [at];
		};
		// A line from the tray to a piece on the boards goes to the strip where that is lowest. begins: for each of its lowest places, the point of the piece on its strip.
		const ends = new Map();
		const begins = new Map();
		const pulled = [];
		// While something is dragged, the tray is where it was.
		const top = before && before.tray ? before.tray.box.top : Tray.top(area);
		for (const line of this.#dashed(points, (point) => net(point.node), (point) => piece(point.node), { nets: tray_nets, top: top })) {
			if (!line.piece) {
				missing.push(line);
				continue;
			}
			let lowest = [];
			for (const { at } of line.piece)
				for (const place of dragged.has(at) ? [] : places_of(at)) {
					if (lowest.length && place[1] < lowest[0][1]) continue;
					if (lowest.length && place[1] > lowest[0][1]) lowest = [];
					if (!lowest.includes(place)) lowest.push(place);
					if (!begins.has(place) || Math.abs(begins.get(place)[0] - place[0]) > Math.abs(at[0] - place[0])) begins.set(place, at);
				}
			if (!lowest.length) pulled.push({ net: line.net, at: line.piece[0].at });
			else if (ends.has(line.net)) ends.get(line.net).push(lowest);
			else ends.set(line.net, [lowest]);
		}
		const on_boards = missing.slice();
		const given = { document: document, area: area, ends: ends, net: (part, terminal) => {
			const name = net(pin(part, terminal));
			return counts.get(name) > 1 ? name : null;
		} };
		const tray = !waiting.length ? null : (before && before.tray ? Tray.keep(before.tray, waiting, given) : null) || Tray.lay(waiting, given);
		const joined = new Map();
		for (const join of tray ? tray.joins : []) {
			joined.set(join.net, join.pins);
			for (const [index, { part, terminal, at }] of join.pins.entries()) {
				if (!index) continue;
				const last = join.pins[index - 1];
				missing.push({ net: join.net, a: pin(last.part, last.terminal), b: pin(part, terminal), from: last.at, to: at });
			}
			const [{ part, terminal, at }] = join.pins;
			for (const end of join.ends) missing.push({ net: join.net, a: nodes.get(begins.get(end.at)), b: pin(part, terminal), from: begins.get(end.at), to: at });
		}
		for (const { net: name, at } of pulled) {
			let nearest = null;
			for (const other of joined.get(name)) {
				const distance = Math.hypot(other.at[0] - at[0], other.at[1] - at[1]);
				if (!nearest || distance < nearest.distance) nearest = { pin: other, distance: distance };
			}
			const line = { net: name, a: nodes.get(at), b: pin(nearest.pin.part, nearest.pin.terminal), from: at, to: nearest.pin.at };
			missing.push(line);
			on_boards.push(line);
		}
		return { missing: missing, tray: tray, lay: () => {
			const jumpers = new Map();
			for (const [id, way] of ways_of())
				if (!moved.has(id)) jumpers.set(id, way);
			// A strip's name stays as the circuit changes; where a line ends that ends in none is a part of what it is.
			const name_of = (at) => nodes.get(at).startsWith("strip:") ? nodes.get(at) : nodes.get(at) + ' ' + Circuit.key(at[0], at[1]);
			const straight = [];
			const across = [];
			for (const { net: name, from, to } of on_boards) {
				if (dragged.has(from) || dragged.has(to)) straight.push({ net: name, path: [from, to] });
				else across.push({ key: [name_of(from), name_of(to)].sort().join(' '), net: name, starts: places_of(from), ends: places_of(to) });
			}
			// The lines from the tray, each from where it leaves that. A strip has one at most.
			const up = [];
			for (const { net: name, ends: own } of tray ? tray.joins : [])
				for (const end of own) up.push({ key: "tray " + name_of(begins.get(end.at)), net: name, starts: [[end.x, tray.box.top]], ends: places_of(begins.get(end.at)), end: end });
			const ways = Ways.lay(document, across.concat(up), jumpers, still, tray ? tray.box.top : Infinity);
			const over = new Map();
			for (const { key, end } of up) over.set(end, ways.get(key));
			const lines = tray ? Tray.lines(tray, names, over) : [];
			const add = (name, path, dots) => lines.push({ net: name, name: names.get(name) || null, paths: [path], dots: dots, rooms: [] });
			for (const { net: name, path } of straight) add(name, path, []);
			for (const { key, net: name, starts, ends: own } of across) {
				const path = ways.get(key) || [starts[0], own[0]];
				add(name, path, [path[0], path[path.length - 1]]);
			}
			return lines;
		} };
	}

	/*
		What the dashed lines of each net are called, Map(net -> name): as the circuit names it, or "Ground"; and one that it does not name by the pin of a block on it, "X1.Q", as messages do (Circuit.js), since the wires of a
		block's box all look alike. net: what gives the net of a node.
	*/
	static #names(document, drawn, net) {
		const names = new Map();
		const own = new Set();
		for (const part of document.parts) own.add(part.id);
		for (const { part, key } of drawn.terminals) {
			const name = part.type === "ground" ? "Ground" : Parts.net_name(part);
			const root = net(drawn.find(key));
			if (name !== null && own.has(part.id) && !names.has(root)) names.set(root, name);
		}
		for (const part of document.parts) {
			if (!Blocks.is(part)) continue;
			for (const [index, pin] of Parts.pin_names(part).entries()) {
				const root = net("pin:" + part.id + ':' + index);
				if (!names.has(root)) names.set(root, part.id + '.' + pin);
			}
		}
		return names;
	}

	/*
		The dashed lines between points: for each net, the shortest lines that join its pieces into one (Prim's method: from the pieces
		joined so far, the nearest point of another piece, again and again). net and piece give a point's; a line is { net, a, b, from, to }.
		tray: { nets, top }, the nets that have a lane in the tray, which begins at that height, or null: a line to a lane is { net, piece }, the points of the piece that it joins.
	*/
	static #dashed(points, net, piece, tray = null) {
		const by_net = new Map();
		const add = (root, own, point) => {
			if (!by_net.has(root)) by_net.set(root, new Map());
			const pieces = by_net.get(root);
			if (!pieces.has(own)) pieces.set(own, []);
			pieces.get(own).push(point);
		};
		const lane = { at: null };
		for (const point of points) add(net(point), piece(point), point);
		if (tray)
			for (const root of tray.nets) add(root, lane, lane);
		const distance_of = (from, to) => from !== lane && to !== lane ? Math.hypot(to.at[0] - from.at[0], to.at[1] - from.at[1]) : tray.top - (from === lane ? to : from).at[1];
		const lines = [];
		for (const [root, pieces] of by_net) {
			if (pieces.size < 2) continue;
			// For each piece not joined yet, its points' nearest point among the joined ones.
			const waiting = new Map();
			let joined = null;
			for (const [own, list] of pieces) {
				if (!joined) joined = list;
				else waiting.set(own, { list: list, distance: Infinity, from: null, to: null });
			}
			while (waiting.size) {
				let nearest = null;
				for (const [own, entry] of waiting) {
					for (const from of joined) {
						for (const to of entry.list) {
							const distance = distance_of(from, to);
							if (distance >= entry.distance) continue;
							entry.distance = distance;
							entry.from = from;
							entry.to = to;
						}
					}
					if (!nearest || entry.distance < waiting.get(nearest).distance) nearest = own;
				}
				const { list, from, to } = waiting.get(nearest);
				if (from !== lane && to !== lane) lines.push({ net: root, a: from.node, b: to.node, from: from.at, to: to.at });
				else lines.push({ net: root, piece: pieces.get(piece(from === lane ? to : from)) });
				joined = list;
				waiting.delete(nearest);
			}
		}
		return lines;
	}
}
