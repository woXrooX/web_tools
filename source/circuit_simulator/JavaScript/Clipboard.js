/*
	circuit_simulator: copy, cut, paste and duplicate (roadmap step 2.3) without the DOM. Node tests it
	(Tests/clipboard.js); Editor.js and App.js use it.

	A copy is a fragment: { parts, wires, probes, notes, boards, jumpers }, plain data in the document's format, with the grid
	points they had. What a copy takes (take): the selected parts, wires, probes and notes, and the wires between copied parts;
	a current or power probe only with its part (roadmap step 3.1), and it names the part's copy once pasted.
	Those are the wires, not selected, of the nets the copied parts and wires are on (Circuit.connections) whose ends
	all touch what is copied: a copied part's terminal, a selected wire, or another wire that comes along. So a wire
	that leads to a part left behind stays behind, and so does every wire that only reaches the copy through it, while a
	run of several wires from one copied part to another comes along whole. A cut removes exactly what its copy took.
	On the breadboard (roadmap step 5.1) the same holds: the selected boards and jumpers; with a board everything that is on the
	copied boards only (Placing.on_boards); and the jumpers whose two ends are each in a strip that a copied part, a copied jumper
	or another jumper that comes along is in.

	The clipboard holds a circuit file's text (text): Circuit.js's format, saved as Save saves it, with only what was
	copied. So a copy pasted into a text editor is a circuit file, and the text of a saved file pastes
	too. It reads back through Circuit.read (read), which lists what it repaired.

	A paste (place) adds copies with fresh names: a copied R1 becomes the next free R number, as a placed part does,
	and wires, probes and notes take the next free W, P and N numbers, so names never collide. Net labels and power
	symbols keep their net's name (roadmap step 2.4): a pasted VCC symbol is on the board's VCC, which is what a name is
	for, and the editor says which names the paste joined (named_joins).
	Where it lands (landing): one step, two grid squares right and two down, from where it was copied when that spot is
	in view, as in infinite_canvas; otherwise its middle goes to the grid point under the pointer, or in the middle of
	the view. Then it takes the
	nearest spot, in rings of two-square steps, where it lies clear of the board (touches is false there): none of its
	conductors touches one on the board by the rules of Circuit.connections (no terminal or wire vertex of either lies on
	a terminal or wire of the other), since that would join them unseen; and no part's box of either overlaps the
	other's parts or is crossed by its wires, so a pasted part never lies on another or on a wire, where it would look
	connected. Wires may cross; crossings never connect. Notes are no conductors: they may lie over anything, and only
	count for the area a paste covers (box, by Circuit.note_box). When no spot within #rings rings is clear, it lands
	right of everything on the board.
	A part exists once and has a place in each view, and so has its copy: what was on a breadboard lands there too, in free holes
	(Placing.landing gives that shift). With no room there the copies wait in the tray, and copied jumpers are left out.
*/
class Clipboard {
	/////////////////////////// Static

	/////////// Variables

	// How far a paste lands from what it copies, in grid squares, when that spot is in view: right and down.
	static step = [2, 2];

	// The lists of things a fragment has, as a document has them.
	static #lists = ["parts", "wires", "probes", "notes", "boards", "jumpers"];
	// How many rings of two-square steps a paste looks through for a clear spot.
	static #rings = 25;
	// The side, in grid squares, of the squares the board's part boxes are filed under for touches.
	static #bucket = 8;


	/////////// APIs

	// What a copy of a selection (a Set of ids) takes, as a fragment (see the header), or null when it takes nothing.
	static take(document, selected) {
		const selection = Placing.on_boards(document, selected);
		const parts = document.parts.filter((part) => selection.has(part.id));
		const chosen = document.wires.filter((wire) => selection.has(wire.id));
		const connections = Circuit.connections(document);
		const group = (point) => connections.find(Circuit.key(point[0], point[1]));
		// The nets of what is copied, and the copied parts' terminals.
		const nets = new Set(chosen.map((wire) => group(wire.points[0])));
		const terminals = new Set();
		for (const terminal of connections.terminals) {
			if (!selection.has(terminal.part.id)) continue;
			nets.add(connections.find(terminal.key));
			terminals.add(terminal.key);
		}
		// The wires of those nets, less each one with an end on nothing that is copied or still kept, until none is.
		let kept = document.wires.filter((wire) => !selection.has(wire.id) && nets.has(group(wire.points[0])));
		const held = (point, self) => terminals.has(Circuit.key(point[0], point[1])) || chosen.some((wire) => this.#on_wire(point, wire.points)) || kept.some((wire) => wire !== self && this.#on_wire(point, wire.points));
		for (let changed = true; changed;) {
			const next = kept.filter((wire) => held(wire.points[0], wire) && held(wire.points[wire.points.length - 1], wire));
			changed = next.length !== kept.length;
			kept = next;
		}
		const taken = new Set(chosen.concat(kept).map((wire) => wire.id));
		const boards = [];
		for (const board of document.boards)
			if (selection.has(board.id)) boards.push(board);
		const fragment = {
			parts: parts,
			wires: document.wires.filter((wire) => taken.has(wire.id)),
			probes: document.probes.filter((probe) => selection.has(probe.id) && (!probe.kind || parts.some((part) => part.id === probe.part))),
			notes: document.notes.filter((note) => selection.has(note.id)),
			boards: boards,
			jumpers: this.#jumpers(document, parts, selection),
			blocks: Blocks.needed(document, parts)
		};
		return this.#empty(fragment) ? null : this.#copy_of(fragment);
	}

	// The ids a fragment holds: its parts', wires', probes', notes', boards' and jumpers'.
	static ids(fragment) {
		const ids = [];
		for (const key of this.#lists)
			for (const item of fragment[key]) ids.push(item.id);
		return ids;
	}

	// The clipboard text of a fragment: a circuit file holding it, as Save writes one. Boards and jumpers are in it when there are any.
	static text(fragment) {
		const file = { format: Circuit.format, version: Circuit.version, parts: fragment.parts, wires: fragment.wires, probes: fragment.probes, notes: fragment.notes };
		if (fragment.boards.length) file.boards = fragment.boards;
		if (fragment.jumpers.length) file.jumpers = fragment.jumpers;
		if (fragment.blocks.length) file.blocks = fragment.blocks;
		return JSON.stringify(file, null, '\t');
	}

	/*
		The names that a fragment's net labels and power symbols share with the document's, which a paste of it joins
		(see the header), in the fragment's order.
	*/
	static named_joins(document, fragment) {
		const board = new Set(document.parts.map((part) => Parts.net_name(part)).filter((name) => name !== null));
		const names = fragment.parts.map((part) => Parts.net_name(part)).filter((name) => name !== null && board.has(name));
		return names.filter((name, index) => names.indexOf(name) === index);
	}

	/*
		A fragment from clipboard text: { fragment, notes }, notes listing what Circuit.read repaired; null when the text
		is no circuit (not JSON, or JSON that Circuit.recognized refuses) or holds nothing. Its blocks are no types yet: the
		circuit it is pasted into binds them (adopt).
	*/
	static read(text) {
		let data = null;
		try {
			data = JSON.parse(text);
		}
		catch (error) {
			return null;
		}
		if (!Circuit.recognized(data)) return null;
		const read = Blocks.aside(() => Circuit.read(data));
		const fragment = {};
		for (const key of this.#lists) fragment[key] = read.document[key];
		fragment.blocks = read.document.blocks;
		// A probe inside a block of another circuit reads nothing here.
		const probes = [];
		for (const probe of fragment.probes)
			if (!probe.path) probes.push(probe);
		fragment.probes = probes;
		if (this.#empty(fragment)) return null;
		return { fragment: fragment, notes: read.notes };
	}

	// The area a fragment covers on the board, in grid units: { left, top, right, bottom }; left is Infinity for one with nothing there, as a jumper alone.
	static box(fragment) {
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		const take = (left, top, right, bottom) => {
			box.left = Math.min(box.left, left);
			box.top = Math.min(box.top, top);
			box.right = Math.max(box.right, right);
			box.bottom = Math.max(box.bottom, bottom);
		};
		for (const part of fragment.parts) {
			const bounds = Parts.bounds(part);
			take(bounds.left, bounds.top, bounds.right, bounds.bottom);
		}
		for (const wire of fragment.wires)
			for (const [x, y] of wire.points) take(x, y, x, y);
		for (const probe of fragment.probes) {
			const place = Circuit.probe_place(fragment, probe);
			if (!place) continue;
			take(place.point[0], place.point[1], place.point[0], place.point[1]);
			if (place.reference) take(place.reference[0], place.reference[1], place.reference[0], place.reference[1]);
		}
		for (const note of fragment.notes) {
			const area = Circuit.note_box(note);
			take(area.left, area.top, area.right, area.bottom);
		}
		return box;
	}

	/*
		Where a paste of a fragment lands, as a shift [dx, dy] in grid squares (see the header). view: { left, top, right,
		bottom }, the grid area the board shows; target: the grid point under the pointer, or in the middle of the view,
		where its middle goes when its step is out of view.
	*/
	static landing(document, fragment, view, target) {
		const box = this.box(fragment);
		if (box.left === Infinity) return [0, 0];
		const step = this.step;
		const in_view = box.right + step[0] >= view.left && box.left + step[0] <= view.right && box.bottom + step[1] >= view.top && box.top + step[1] <= view.bottom;
		const wanted = in_view ? step.slice() : [Math.round(target[0] - (box.left + box.right) / 2), Math.round(target[1] - (box.top + box.bottom) / 2)];
		const index = this.#index(document);
		const shape = this.#shape(fragment);
		for (let ring = 0; ring <= this.#rings; ring++) {
			const offsets = [];
			for (let dx = -ring; dx <= ring; dx++)
				for (let dy = -ring; dy <= ring; dy++)
					if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) offsets.push([dx * 2, dy * 2]);
			// The nearest first; then right before left and down before up, as Editor's free spots go.
			offsets.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]) || b[0] - a[0] || b[1] - a[1]);
			for (const [dx, dy] of offsets) {
				const shift = [wanted[0] + dx, wanted[1] + dy];
				if (!this.#touches(index, shape, shift)) return shift;
			}
		}
		// Right of everything on the board, where nothing can touch it.
		let right = -Infinity;
		for (const part of document.parts) right = Math.max(right, Parts.bounds(part).right);
		for (const wire of document.wires)
			for (const [x] of wire.points) right = Math.max(right, x);
		return [Math.ceil(right) + 2 - Math.floor(box.left), wanted[1]];
	}

	// Whether a fragment, shifted by shift, would not lie clear of the document's parts and wires (see the header).
	static touches(document, fragment, shift) {
		return this.toucher(document, fragment)(shift);
	}

	// touches for many shifts of one fragment over a document that stays as it is: a function of the shift, the board looked through once.
	static toucher(document, fragment) {
		const index = this.#index(document);
		const shape = this.#shape(fragment);
		return (shift) => this.#touches(index, shape, shift);
	}

	// A fragment without what only a breadboard has, for a block's sheet (roadmap step 6.1): its boards, its jumpers and its parts' places.
	static off_boards(fragment) {
		const parts = [];
		for (const part of fragment.parts) {
			const copy = Object.assign({}, part);
			delete copy.place;
			parts.push(copy);
		}
		return Object.assign({}, fragment, { parts: parts, boards: [], jumpers: [] });
	}

	/*
		What a paste of a fragment brings with it (roadmap step 6.1; Blocks.merge): { fragment, blocks }, the fragment with
		its instances named as in this project, for landing and place, and the project's definitions with those that it
		needs, which are the types there are from now on; or { problem } when the document is a sheet of one of those
		blocks, which cannot contain itself. The project is left as it is.
	*/
	static adopt(document, fragment) {
		const project = Blocks.project_of(document);
		if (!fragment.blocks || !fragment.blocks.length) return { fragment: fragment, blocks: project.blocks };
		const draft = { blocks: JSON.parse(JSON.stringify(project.blocks)) };
		const ids = Blocks.merge(draft, fragment.blocks);
		const parts = [];
		for (const part of fragment.parts) {
			const id = Blocks.id_of(part.type);
			if (id === null || !ids.has(id)) {
				parts.push(part);
				continue;
			}
			const own = document.path ? Blocks.at(project, document.path) : null;
			if (own && Blocks.holds(draft, ids.get(id), own.id)) return { problem: "Not pasted: it holds " + own.name + ", and this is inside " + own.name + ": a block cannot contain itself." };
			parts.push(Object.assign({}, part, { type: Blocks.type_of(ids.get(id)) }));
		}
		const blocks = project.blocks.concat(draft.blocks.slice(project.blocks.length));
		Blocks.bind(blocks);
		return { fragment: Object.assign({}, fragment, { parts: parts, blocks: Blocks.needed({ blocks: blocks }, parts) }), blocks: blocks };
	}

	/*
		Adds copies of a fragment to a document, shifted by shift, with fresh names (see the header); holes, how far what is on a
		breadboard is shifted there (Placing.landing), or null when it has no place there. Returns { ids, copy }:
		the ids of the copies, and the copies as a fragment, for the next paste to step on from. The document has the
		blocks of the fragment's instances (adopt).
	*/
	static place(document, fragment, shift, holes = null) {
		const copy = JSON.parse(JSON.stringify(fragment));
		if (holes) Placing.shift_by(copy, holes[0], holes[1]);
		else {
			for (const part of copy.parts) delete part.place;
			copy.boards = [];
			copy.jumpers = [];
		}
		// Each copied part's new id, for the current and power probes that name it.
		const renamed = new Map();
		for (const part of copy.parts) {
			const id = Parts.next_id(Parts.types[part.type].prefix, document.parts);
			renamed.set(part.id, id);
			part.id = id;
			part.x += shift[0];
			part.y += shift[1];
			document.parts.push(part);
		}
		for (const wire of copy.wires) {
			wire.id = Circuit.next_wire_id(document);
			wire.points = wire.points.map(([x, y]) => [x + shift[0], y + shift[1]]);
			document.wires.push(wire);
		}
		const probes = [];
		const taken = new Set();
		for (const probe of Blocks.project_of(document).probes) taken.add(probe.id);
		for (const probe of copy.probes) {
			let number = 1;
			while (taken.has('P' + number)) number++;
			probe.id = 'P' + number;
			taken.add(probe.id);
			if (probe.kind) {
				probe.part = renamed.get(probe.part);
			}
			else {
				probe.x += shift[0];
				probe.y += shift[1];
				if (probe.reference) probe.reference = [probe.reference[0] + shift[0], probe.reference[1] + shift[1]];
			}
			probes.push(probe);
		}
		if (probes.length) document.probes = document.probes.concat(probes);
		for (const note of copy.notes) {
			note.id = Circuit.next_note_id(document);
			note.x += shift[0];
			note.y += shift[1];
			document.notes.push(note);
		}
		for (const board of copy.boards) {
			board.id = Circuit.next_board_id(document);
			document.boards.push(board);
		}
		for (const jumper of copy.jumpers) {
			jumper.id = Circuit.next_jumper_id(document);
			document.jumpers.push(jumper);
		}
		// A battery or an instrument lies beside the original, not over it; a part copied without its board, beside one that was, may be in no hole now.
		const placed = [];
		for (const part of copy.parts) {
			placed.push({ part: part });
			if (part.place && Packages.of(part).mount === "box") Object.assign(part.place, Placing.clear(document, part, part.place.x, part.place.y));
		}
		Placing.finish(document, { parts: placed });
		return { ids: this.ids(copy), copy: this.#copy_of(copy) };
	}


	/////////// Helpers

	static #empty(fragment) {
		return !this.ids(fragment).length;
	}

	// A copy of what is on a sheet, as a fragment, which is on none: its probes go where it is pasted.
	static #copy_of(fragment) {
		const copy = JSON.parse(JSON.stringify(fragment));
		for (const probe of copy.probes) delete probe.path;
		return copy;
	}

	// The jumpers a copy takes: the selected ones, and those between what is copied (see the header).
	static #jumpers(document, parts, selection) {
		if (!document.jumpers.length) return [];
		const strip = (point) => {
			const hole = Breadboard.hole_at(document, point[0], point[1]);
			return hole ? hole.strip : null;
		};
		const held = new Set();
		for (const part of parts) {
			if (!part.place) continue;
			const spot = Breadboard.spot(part);
			for (let lead = 0; lead < spot.tips.length; lead++)
				if (!spot.loose[lead]) held.add(strip(spot.tips[lead]));
		}
		let kept = [];
		for (const jumper of document.jumpers) {
			const strips = [strip(jumper.from), strip(jumper.to)];
			if (selection.has(jumper.id)) {
				held.add(strips[0]);
				held.add(strips[1]);
			}
			else if (strips[0] && strips[1]) kept.push({ jumper: jumper, strips: strips });
		}
		// Each jumper with an end in a strip that nothing copied and no other jumper still kept is in goes, until none does.
		for (let count = -1; count !== kept.length;) {
			count = kept.length;
			const next = [];
			for (const each of kept) {
				let both = true;
				for (const own of each.strips) {
					let found = held.has(own);
					for (const other of kept) found = found || (other !== each && other.strips.includes(own));
					both = both && found;
				}
				if (both) next.push(each);
			}
			kept = next;
		}
		const taken = new Set();
		for (const { jumper } of kept) taken.add(jumper);
		const jumpers = [];
		for (const jumper of document.jumpers)
			if (taken.has(jumper) || selection.has(jumper.id)) jumpers.push(jumper);
		return jumpers;
	}

	// True when a grid point lies on a wire's path (or is its only point).
	static #on_wire(point, points) {
		if (points.length === 1) return points[0][0] === point[0] && points[0][1] === point[1];
		for (let index = 0; index < points.length - 1; index++) {
			if (Circuit.on_segment(point, points[index], points[index + 1])) return true;
		}
		return false;
	}

	/*
		The board, indexed for touches: points, the keys of its terminals and wire vertices, also by row and column
		(point_rows, point_columns: Map(row or column -> [column or row])); rows and columns, Map(row or column -> [[low,
		high]]) of its level and upright wire segments; slanted, its other segments (old files); boxes, its parts' boxes
		(Parts.bounds) by square of #bucket grid squares (Map(key -> [box])).
	*/
	static #index(document) {
		const index = { points: new Set(), point_rows: new Map(), point_columns: new Map(), rows: new Map(), columns: new Map(), slanted: [], boxes: new Map() };
		const push = (map, key, item) => {
			if (!map.has(key)) map.set(key, []);
			map.get(key).push(item);
		};
		const add = (x, y) => {
			const key = Circuit.key(x, y);
			if (index.points.has(key)) return;
			index.points.add(key);
			push(index.point_rows, y, x);
			push(index.point_columns, x, y);
		};
		for (const part of document.parts) {
			for (const [x, y] of Parts.terminals(part)) add(x, y);
			const box = Parts.bounds(part);
			for (const key of this.#buckets(box)) push(index.boxes, key, box);
		}
		for (const wire of document.wires) {
			for (const [x, y] of wire.points) add(x, y);
			for (let at = 0; at < wire.points.length - 1; at++) {
				const a = wire.points[at];
				const b = wire.points[at + 1];
				if (a[1] === b[1]) push(index.rows, a[1], [Math.min(a[0], b[0]), Math.max(a[0], b[0])]);
				else if (a[0] === b[0]) push(index.columns, a[0], [Math.min(a[1], b[1]), Math.max(a[1], b[1])]);
				else index.slanted.push([a, b]);
			}
		}
		return index;
	}

	// The keys of the squares of #bucket grid squares that a box (or a segment's box) reaches into.
	static #buckets(box) {
		const size = this.#bucket;
		const keys = [];
		for (let x = Math.floor(box.left / size); x <= Math.floor(box.right / size); x++)
			for (let y = Math.floor(box.top / size); y <= Math.floor(box.bottom / size); y++) keys.push(x + ',' + y);
		return keys;
	}

	// A fragment's shape: points, its terminals and wire vertices; segments, its wires' segments; boxes, its parts' boxes.
	static #shape(fragment) {
		const points = [];
		const segments = [];
		for (const part of fragment.parts) points.push(...Parts.terminals(part));
		for (const wire of fragment.wires) {
			points.push(...wire.points);
			for (let at = 0; at < wire.points.length - 1; at++) segments.push([wire.points[at], wire.points[at + 1]]);
		}
		return { points: points, segments: segments, boxes: fragment.parts.map((part) => Parts.bounds(part)) };
	}

	// Whether a fragment's shape, shifted, touches the board (index): see the header.
	static #touches(index, shape, shift) {
		const [dx, dy] = shift;
		const within = (spans, value) => spans ? spans.some(([low, high]) => low <= value && value <= high) : false;
		// The board's part boxes near a box.
		const near = (box) => {
			const found = new Set();
			for (const key of this.#buckets(box))
				for (const other of index.boxes.get(key) || []) found.add(other);
			return found;
		};
		// A terminal or vertex of the paste on a conductor of the board, or inside one of its parts.
		for (const [px, py] of shape.points) {
			const x = px + dx;
			const y = py + dy;
			if (index.points.has(Circuit.key(x, y)) || within(index.rows.get(y), x) || within(index.columns.get(x), y)) return true;
			if (index.slanted.some(([a, b]) => Circuit.on_segment([x, y], a, b))) return true;
			for (const box of near({ left: x, top: y, right: x, bottom: y }))
				if (box.left < x && x < box.right && box.top < y && y < box.bottom) return true;
		}
		// A terminal or vertex of the board on a wire of the paste, or a wire of the paste across one of its parts.
		for (const [a, b] of shape.segments) {
			const from = [a[0] + dx, a[1] + dy];
			const to = [b[0] + dx, b[1] + dy];
			if (this.#point_on(index, from, to)) return true;
			if (from[0] !== to[0] && from[1] !== to[1]) continue;
			const run = { left: Math.min(from[0], to[0]), top: Math.min(from[1], to[1]), right: Math.max(from[0], to[0]), bottom: Math.max(from[1], to[1]) };
			for (const box of near(run))
				if (this.#crosses(run, box)) return true;
		}
		// A part of the paste over a part of the board, or over a terminal, vertex or wire of the board.
		for (const part_box of shape.boxes) {
			const box = { left: part_box.left + dx, top: part_box.top + dy, right: part_box.right + dx, bottom: part_box.bottom + dy };
			for (const other of near(box))
				if (box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom) return true;
			for (let y = Math.floor(box.top) + 1; y < box.bottom; y++) {
				if ((index.point_rows.get(y) || []).some((x) => box.left < x && x < box.right)) return true;
				if ((index.rows.get(y) || []).some(([low, high]) => this.#crosses({ left: low, top: y, right: high, bottom: y }, box))) return true;
			}
			for (let x = Math.floor(box.left) + 1; x < box.right; x++) {
				if ((index.columns.get(x) || []).some(([low, high]) => this.#crosses({ left: x, top: low, right: x, bottom: high }, box))) return true;
			}
		}
		return false;
	}

	// Whether a level or upright run (a box of no width or no height) passes through the inside of a box.
	static #crosses(run, box) {
		if (run.top === run.bottom) return box.top < run.top && run.top < box.bottom && Math.max(run.left, box.left) < Math.min(run.right, box.right);
		return box.left < run.left && run.left < box.right && Math.max(run.top, box.top) < Math.min(run.bottom, box.bottom);
	}

	// Whether a terminal or wire vertex of the board (index) lies on the segment from a to b.
	static #point_on(index, a, b) {
		if (a[1] === b[1]) return (index.point_rows.get(a[1]) || []).some((x) => Math.min(a[0], b[0]) <= x && x <= Math.max(a[0], b[0]));
		if (a[0] === b[0]) return (index.point_columns.get(a[0]) || []).some((y) => Math.min(a[1], b[1]) <= y && y <= Math.max(a[1], b[1]));
		return Array.from(index.points, (key) => key.split(',').map(Number)).some((point) => Circuit.on_segment(point, a, b));
	}
}
