/*
	circuit_simulator: the board, the schematic's view: its drawing and hit testing. Its camera, and the marks it shares with the
	breadboard's view (captions, probes, the measure tool's, the voltage scale), are Camera.js's. Parts, wires and probes sit on grid points.

	What is drawn comes from the engine's results only (protocol: "Never fake it"): current dots move along a segment
	at a speed proportional to the current the engine computed for it, LED glow follows the computed current.

	Wires (roadmap step 2.2): junction dots come from the connection rules (Circuit.junctions, which App computes once
	per change), also while something is dragged. A touched net is drawn over a wash, with a ring on every part end of
	it and a label with its name and voltage (scene.net, from App). A wire being drawn is dashed, with a dot where its
	next leg starts; a ring marks the terminal or wire it would start or end on, and a cross the keyboard's cursor
	(scene.preview, from Editor).

	Names and notes (roadmap step 2.4): a net label's or power symbol's name is part of its symbol, in the monospace
	font at Parts.name_size, along the symbol and never upside down; such parts have no caption. A probe's label gives
	its net's name when it has one. Notes are drawn first, under the circuit, in the sans font at Circuit.note_size, from
	their grid point at the top left; their box (note_box) is measured from the text drawn, for hit testing, the
	selection's outline and Fit.

	Captions (roadmap step 2.5): a part's id and value beside it (Camera.js), its place given by caption_layout, which
	drawing, hit testing (caption_at) and App's value editor share. Its letters keep their size at any zoom, so below
	#crowded_zoom, where those of a large circuit would lie over each other, one shows only where it has room (#leave_out),
	and so does a net's voltage.
	A bench instrument's display (roadmap step 3.2) is a line of its own under its caption (layout.display): the text
	Parts.display gives for the latest reading (a meter's reading, a supply's voltage, current and mode), in the
	monospace font on the well colour inside a line_strong border, as an instrument's display window. With no reading
	(before the first snapshot, or a part left out) it shows nothing. A motor has such a line too (roadmap step 4.9): its speed, or
	a stepper's angle and the steps it has lost; and its symbol has a mark on its shaft that turns as computed (Shafts.js).

	Adjust and measure (roadmap step 2.6): a wiper's handle is its upright line from the track to its bend, found by
	wiper_at for a drag. With Voltages on, every wire is drawn in its net's voltage's colour (scene.voltage_scale;
	Camera.js), with a legend. A part of more than two terminals carries current dots on each of its leads
	(Parts.types[type].leads), with the current into that terminal.

	Probes (roadmap step 3.1; Camera.js draws them): a voltage probe is on its grid point, a current probe on its part's lead
	(Parts.lead_clip), a power probe in the middle of its part (Parts.middle), one of a motor's shaft on its rim and one of a chip's temperature as far out (Circuit.inner_place). probe_at finds each where it is drawn, either
	end of a probe between two points. With the probe tool, the editor's preview shows where a drag would put a probe
	between two points (between) and the lead a tap would clip a current probe on (clip), or the end whose voltage it would read (target).

	What a press is on: the part in whose box it is, else the part or the wire that is nearest, within a few pixels of the screen (item_at). A part's end counts within a fingertip, and at most half
	the way to the middle of its part (end_at): there a drag draws a wire, and a tap with measure or probe is about its net. So a part's middle is the part's at any zoom, also where the part is smaller than
	a fingertip, as on a phone at Fit. Where a wire is being drawn, its ends go to the nearest end or wire, wherever that is (terminal_at, wire_at). pressed_at is a press with select, and tapped_at a tap with measure or probe.

	Logic (roadmap steps 6.3 and 6.5): a bus is thicker, and with Voltages on, a wire of logic has the color above 0 V while it
	is 1 and 0 V's while it is 0, is dashed while it is unknown (X) and dotted while nothing drives it (Z), and its pill
	gives its value, a bus's in hexadecimal. A small diamond on a gate's lead marks a bridge, where a net's voltage is read as
	logic or driven by it.

	The breadboard (roadmap step 5.1): a connection that only the breadboard has is a dashed line here too (scene.missing),
	in the soft ink, thinner than a wire; a part that is damaged (step 5.3; scene.damaged) has a × beside it.

	What is inside (Insides.js, Depth.js): a block or a gate has what it is made of in it, always, far smaller. A sheet that lies so in a part of another one is drawn as any other, by the same code, with a camera of its own, and what is
	inside its parts in turn (#draw_plane). It comes into sight as one zooms in: at first as faint lines, then clear, with the texts of its symbols from the zoom clear on, and with captions, probes and readings once its parts can be taken hold of (Insides.hold). The block's name, which was
	in the middle of its box, is then with its id above it, and the names of its pins go outside, beside their leads. The lines from the pins to the ports are Insides.js's links, in their nets' colours. A sheet that is not
	simulated is drawn in the faintest ink and says so, and so is, with its caption and its pins' names, a part or a block that is left out as it is not wired yet (Unwired.js; scene.unwired), but where a warning names it: that is the one that needs a wire. Lines, dots and the texts in symbols grow slower than what they are on past a zoom of 200 % (#finer): a block that fills the screen has no beams for its outline.
	Only what is in view is drawn (#in_view), and an inside that is still small as one path (#draw_outlines).

	A block's border can have a color that somebody picked (Blocks.js; 2026-12-29), so that it is found at a glance: it is drawn over the ends of its leads, heavier than a symbol's lines and from far no thinner than the eye can find (#border).
	It keeps the color while the block is selected or in use, as that may be the one that is being picked, and is heavier still then; only what is wrong with the block takes its place.
*/
class Board extends Camera {
	/////////////////////////// Static

	/////////// Variables

	static view = { x: 120, y: 120, zoom: 1 };
	// The zoom of an inside from which it is drawn in full, its currents' dots with it, and no longer as one path.
	static clear = 0.25;

	// World units: wire and symbol stroke widths, dot radius, junction radius.
	static #stroke = 1.6;
	static #dot = 2.4;
	static #junction = 3.2;
	// Screen pixels: the smallest junction dot, and the touched net's wash at least.
	static #junction_screen = 2.6;
	static #net_wash = 9;
	// How wide a wash is at most on an inside, in its squares: small as it is, one wire's would else cover its neighbours.
	static #wash_inside = 1.2;
	// How wide a signal's trail is at most, in grid squares.
	static #trail_share = 0.3;
	// The zoom below which a caption shows only where it has room; the captions that have none, by their sheet's path and their part's id: "caption", or "value" when only that is left out; and the boxes on the screen that texts have taken (#take_room).
	static #crowded_zoom = 0.5;
	static #left_out = new Map();
	static #taken = [];
	// The zoom past which lines, dots and the texts in symbols grow slower (#finer), and how: the power of the share by which it is past.
	static #plain_zoom = 2;
	static #slower = 0.85;
	/*
		The size of the view, { width, height }, by which what is inside the present scene's blocks comes into sight, and takes the place of their names: the screen's, which this class has. null where a scene has none of that,
		as a picture of a sheet as a whole, which has their names in their boxes.
	*/
	static #looked_into = this;
	// Screen pixels: the size of a pin's name outside of its box, and how far a caption can reach past its part, with a block's name at its longest (Blocks.name_limit).
	static #pin_size = 11.5;
	static #widest_caption = 320;
	// Wires of logic (roadmap step 6.3): how much thicker a bus is, and the dashes, in world units, of a wire that is unknown and of one that nothing drives. A symbol's dots, in grid squares, and half the width of a bridge's diamond (roadmap step 6.5).
	static #bus_weight = 2.2;
	static #dashes = { unknown: [7, 5], open: [0.1, 5] };
	static #dots = [0.01, 0.2];
	static #bridge = 0.2;
	// The border of a block in a color of its own: how much heavier it is than a symbol's line; its least width in screen pixels, and the most that this may be of the box's shorter side; how much heavier it is still while the block is selected or in use; and how much of it shows on a sheet that is not simulated.
	static #border_look = { weight: 1.5, screen: 2, share: 1 / 12, heavier: 4 / 3, idle: 0.45 };
	// The wires that are buses, by their sheet's path: { compiled, wires: Set of ids }, compiled the circuit that they were found in.
	static #buses = new Map();
	// World units: the space around a note's text, in its outline and its hit box.
	static #note_pad = 4;
	// The measured width of each line of note text in world units, by font and line; cleared when the fonts are read again.
	static #widths = new Map();


	/////////// APIs

	// The notes' measured widths go with the fonts they were measured in.
	static set_look(colors, fonts) {
		super.set_look(colors, fonts);
		Board.#widths = new Map();
	}

	// Which captions the screen has no room for stays known (#leave_out), as taps on them are found by it.
	static elsewhere(place, look, draw) {
		const kept = [this.#left_out, this.#taken];
		try {
			return super.elsewhere(place, look, draw);
		}
		finally {
			[this.#left_out, this.#taken] = kept;
		}
	}

	/*
		Shows every part, wire and note in the free area (Camera.show_box), with the captions beside them. A caption's letters keep
		their size at any zoom, so how far they reach past the parts shows only once there is a zoom: then the box grows by it. The
		smaller zoom of that box brings the parts together and not the letters, so a little may still stick out: each pass leaves less.
		frame: the box to show in place of the parts', in the same units, for what is inside a part (Insides.frame), or null.
	*/
	static fit(circuit, free, frame = null) {
		const box = frame ? Object.assign({}, frame) : this.box(circuit);
		// What is inside a part has its own space around it.
		const margin = frame ? 0.5 : 3;
		this.show_box(box, free, margin);
		if (!box) return;
		const gap = 8;
		for (let pass = 0; pass < 8; pass++) {
			let left = 0;
			let right = 0;
			for (const part of circuit.parts) {
				const caption = this.caption_layout(part);
				if (!caption) continue;
				for (const line of caption.value ? [caption.id, caption.value] : [caption.id]) {
					left = Math.max(left, free.left + gap - line.left);
					right = Math.max(right, line.right + gap - this.width + free.right);
				}
			}
			if (left < 1 && right < 1) return;
			const square = this.grid * this.view.zoom;
			box.left -= left / square;
			box.right += right / square;
			this.show_box(box, free, margin);
		}
	}

	// The box around every part, wire and note, { left, top, right, bottom } in grid squares, or null when there is none.
	static box(circuit) {
		let left = Infinity;
		let top = Infinity;
		let right = -Infinity;
		let bottom = -Infinity;
		const take = (x, y) => {
			left = Math.min(left, x);
			top = Math.min(top, y);
			right = Math.max(right, x);
			bottom = Math.max(bottom, y);
		};
		for (const part of circuit.parts) {
			const box = Parts.bounds(part);
			take(box.left, box.top);
			take(box.right, box.bottom);
		}
		for (const wire of circuit.wires)
			for (const point of wire.points) take(point[0], point[1]);
		for (const note of circuit.notes) {
			const box = this.note_box(note);
			take(box.left, box.top);
			take(box.right, box.bottom);
		}
		return left === Infinity ? null : { left: left, top: top, right: right, bottom: bottom };
	}

	/*
		Draws a scene: { document, compiled, live, selection, hover, hover_value, editing_value, highlight, junctions, net,
		preview, phases, arrows, settings }. hover_value: the value under the pointer, { part, key }, or null; editing_value: the
		value the value editor edits, { part, key }, or null (App.value_editing). phases: how far each current's dots have moved;
		arrows: null, or what arrowheads in their place show (Arrows.shown).
		live: null, or { readings: Map(part id -> reading), voltage(node), flows: Map(segment -> { current, determined }),
		issues: Map(part id -> list) }. highlight: { parts: Map(part id -> "danger" | "warn"), nodes: Map(node -> "danger" | "warn") },
		from errors and warnings. A part over an absolute maximum rating, or damaged by one (damaged: Map(part id -> its damage)), is drawn in the danger colour. unwired: the ids of the parts that are left out of the simulation as they are not wired yet, a Map or a Set (Circuit.compile's left_out), or null. junctions:
		Circuit.junctions of the document as it is drawn, or null. missing: the connections only the breadboard has (roadmap
		step 5.1), [{ net, from, to }], or null. net: the touched net, or null: { wires: Set of wire
		ids, pins: [[x, y]], at: [x, y] or null for no label, text, dashed: its name among the dashed lines }. preview: { wire, anchor, target, cursor, ghost, marquee, between, clip },
		each optional: between, { from, to }, grid points, a probe between two points being drawn; clip, { point, toward },
		where a current probe would clip on (Circuit.probe_place). probe_values: Map(probe id -> what it reads now, or null
		when it reads nothing), or null before a snapshot; trace_colors: the scope's colours, a probe's by its place in
		the list.
		voltage_scale: with Voltages on, the full scale of the wire colours in volts (0 while every voltage is 0), else
		null; legend: whether the scale's legend shows here, at the bottom left of the free area, raised by legend_lift pixels (over a
		phone's view controls); free: the board's free area, the pixels from each edge that something lies over
		(Views.free_area).
		measure: the measure tool's marks (App's #measure_scene), or null.
		insides: what is in sight inside the parts, [{ part, place, scene }], place where it is there (Insides.of) and scene such a scene, or left out where the parts are boxes with their names alone. Of such a one: used, whether it is the sheet in use; held, whether its parts can be taken hold of; far, whether it is so small
		(clear) that it is drawn as one path, without texts and dots; idle, whether it is not simulated; and kept, an object of its own for as long as nothing on it changes, where what is worked out for it stays. far, idle and
		kept are also those of an inner sheet that the drawing begins with.
		around: the places of the sheets from the one in use, which the camera is of, out to this one, or left out where this is that one. screen: the size of the view on the screen, { width, height }, where a picture shows a part of it, or left out.
	*/
	static draw(scene) {
		const context = this.context;
		const shown = this.view;
		this.#looked_into = scene.insides ? scene.screen || this : null;
		try {
			for (const place of scene.around || []) this.view = Insides.around(place, this.view);
			this.paint_background(context);
			this.#draw_plane(context, scene, 1);
			// What keeps its size on the screen lies over all planes: labels, probes, selection boxes, the marquee.
			this.onto(context, "over");
			this.#left_out = new Map();
			this.#taken = [];
			this.#draw_marks(context, scene, null);
			const scale = this.#scale_of(scene);
			if (scale !== null && scene.legend) this.draw_legend(context, scale, scene.free || { left: 0, bottom: 0 }, scene.legend_lift || 0);
		}
		finally {
			this.view = shown;
			this.#looked_into = this;
		}
	}

	// ---- hit testing (world coordinates in, document items out) ----

	/*
		The part under a world point: the one whose box it is in, the last drawn first; else the one whose box is nearest, within margin
		screen pixels. Zoomed out, several boxes are that near, and the one that a tap is in or next to is meant.
	*/
	static part_at(circuit, world, margin_pixels = 6) {
		let best = null;
		for (let index = circuit.parts.length - 1; index >= 0; index--) {
			const part = circuit.parts[index];
			const distance = this.#distance_to_part(part, world);
			if (distance <= margin_pixels / this.view.zoom && (!best || distance < best.distance)) best = { part: part, distance: distance };
		}
		return best ? best.part : null;
	}

	// The wire nearest to a world point, within 7 screen pixels, the last drawn of equals: { wire, segment, distance } with the leg that is nearest, or null.
	static wire_at(circuit, world) {
		const reach = 7 / this.view.zoom;
		let best = null;
		for (let index = circuit.wires.length - 1; index >= 0; index--) {
			const wire = circuit.wires[index];
			for (let segment = 0; segment < wire.points.length - 1; segment++) {
				const a = { x: wire.points[segment][0] * this.grid, y: wire.points[segment][1] * this.grid };
				const b = { x: wire.points[segment + 1][0] * this.grid, y: wire.points[segment + 1][1] * this.grid };
				const distance = this.distance_to_segment(world, a, b);
				if (distance <= reach && (!best || distance < best.distance)) best = { wire: wire, segment: segment, distance: distance };
			}
		}
		return best;
	}

	// The part or the wire at a world point, for a tap: in a part's box, that part; else the nearer of part_at's and wire_at's: { part }, { wire, segment }, or null.
	static item_at(circuit, world) {
		const part = this.part_at(circuit, world);
		const wire = this.wire_at(circuit, world);
		if (part && (!wire || this.#distance_to_part(part, world) <= wire.distance)) return { part: part };
		return wire;
	}

	// The part terminal nearest to a world point, within a fingertip: { part, index, point, distance }. Where a wire begins or ends.
	static terminal_at(circuit, world) {
		let best = null;
		for (const part of circuit.parts) {
			const terminal = this.#terminal_of(part, world);
			if (terminal && (!best || terminal.distance < best.distance)) best = terminal;
		}
		return best;
	}

	/*
		The terminal at a world point as terminal_at has it, for the tools that also take parts, or null where a part itself is meant. At a part
		(part_at) its own terminals count alone, each at most half the way to the middle of its box: so the middle of a part is the part's,
		however small it is on the screen, and so is what is beside its middle.
	*/
	static end_at(circuit, world) {
		const part = this.part_at(circuit, world);
		if (!part) return this.terminal_at(circuit, world);
		const own = this.#terminal_of(part, world);
		if (!own) return null;
		const box = Parts.bounds(part);
		const middle = Parts.middle(part);
		// The point of the box nearest to the one asked about.
		const x = Math.max(box.left, Math.min(box.right, world.x / this.grid));
		const y = Math.max(box.top, Math.min(box.bottom, world.y / this.grid));
		return Math.hypot(own.point[0] - x, own.point[1] - y) <= Math.hypot(own.point[0] - middle[0], own.point[1] - middle[1]) / 2 ? own : null;
	}

	// What a tap at a world point is about, with the tools that read a circuit, measure and probe: { end } as end_at gives it, else item_at's { part } or { wire, segment }; or null.
	static tapped_at(circuit, world) {
		const end = this.end_at(circuit, world);
		return end ? { end: end } : this.item_at(circuit, world);
	}

	/*
		The wiper handle under a world point (roadmap step 2.6), the last drawn first: { part, frame }, with frame the point
		in the part's own frame (Parts.frame_point), or null. The handle is the wiper's upright line from the track to its
		bend (Parts.types[type].wiper), with reach screen pixels around it, at most half a grid square.
	*/
	static wiper_at(circuit, world, reach_pixels = 8) {
		const reach = Math.min(0.5, reach_pixels / (this.view.zoom * this.grid));
		for (let index = circuit.parts.length - 1; index >= 0; index--) {
			const part = circuit.parts[index];
			const wiper = Parts.types[part.type].wiper;
			if (!wiper) continue;
			const frame = Parts.frame_point(part, world.x / this.grid, world.y / this.grid);
			if (Math.abs(frame[0] - Parts.wiper_x(part)) <= reach && frame[1] >= wiper.tip - reach && frame[1] <= wiper.tail + reach) return { part: part, frame: frame };
		}
		return null;
	}

	/*
		The probe drawn at a world point (Circuit.probe_place: a probe between two points at either end), the nearest within a fingertip, the
		last drawn of equals; or null. Over a part's box it reaches half a grid square at most, but no less than its mark, which keeps its
		size: so what shows of a small part beside the mark is the part's.
	*/
	static probe_at(circuit, world) {
		const reach = (this.part_at(circuit, world, 0) ? Math.max(8, Math.min(12, this.grid * this.view.zoom / 2)) : 12) / this.view.zoom;
		let best = null;
		for (let index = circuit.probes.length - 1; index >= 0; index--) {
			const place = Circuit.probe_place(circuit, circuit.probes[index]);
			if (!place) continue;
			for (const point of place.reference ? [place.point, place.reference] : [place.point]) {
				const distance = Math.hypot(point[0] * this.grid - world.x, point[1] * this.grid - world.y);
				if (distance <= reach && (!best || distance < best.distance)) best = { probe: circuit.probes[index], distance: distance };
			}
		}
		return best ? best.probe : null;
	}

	// The note under a world point, within its outline and a fingertip's margin, the last drawn first; or null.
	static note_at(circuit, world) {
		const margin = this.#note_pad + 6 / this.view.zoom;
		for (let index = circuit.notes.length - 1; index >= 0; index--) {
			const box = this.note_box(circuit.notes[index]);
			if (world.x >= box.left * this.grid - margin && world.x <= box.right * this.grid + margin && world.y >= box.top * this.grid - margin && world.y <= box.bottom * this.grid + margin) return circuit.notes[index];
		}
		return null;
	}

	/*
		The caption under a screen point (roadmap step 2.5), the last drawn first: { part, key }, with key the value field
		of the piece of its value under the point (Parts.caption_parts), or null on its id or between its values; or
		null. reach: screen pixels the point may be above or below a line's middle, more for a finger.
	*/
	static caption_at(circuit, point, reach = 8) {
		const left_out = this.#left_out.get(circuit.path || '') || new Map();
		for (let index = circuit.parts.length - 1; index >= 0; index--) {
			const layout = this.#caption(circuit.parts[index], left_out);
			const found = layout ? this.caption_in(layout, point, reach) : null;
			if (found) return { part: circuit.parts[index], key: found.key };
		}
		return null;
	}

	/*
		What a press with select at a point of the canvas is on, but for a probe (probe_at): { item }, its id, with part, wire and segment, or caption (caption_at's, with its reach); or null on empty board.
		A part's caption (roadmap step 2.5): a tap on a value edits it on the board, on the id selects the part, a drag moves the part. Inside a part's box, the part comes first. Then the part or the
		wire there (item_at), and a note. Where nothing is, the part whose end is in reach (end_at).
	*/
	static pressed_at(circuit, point, reach = 8) {
		const world = this.to_world(point);
		const caption = this.part_at(circuit, world, 0) ? null : this.caption_at(circuit, point, reach);
		if (caption) return { item: caption.part.id, caption: caption };
		const on = this.item_at(circuit, world);
		if (on) return on.part ? { item: on.part.id, part: on.part } : { item: on.wire.id, wire: on.wire, segment: on.segment };
		const note = this.note_at(circuit, world);
		if (note) return { item: note.id };
		const end = this.end_at(circuit, world);
		return end ? { item: end.part.id, part: end.part } : null;
	}

	/*
		Where a part's caption goes on the screen (Camera.lay_caption); null for a part with none (ground, net labels,
		power symbols). The id is above the value, or beside the part when it is upright. An instrument with a display
		(roadmap step 3.2: a meter, a bench supply) has a third line for it, nearest the part, kept while it shows
		nothing, so that its caption does not move when a simulation starts or stops. A block whose inside has come into sight,
		over the name in the middle of its box, has the name here, after its id. outline: whether it is the outline of a part that is being placed, in which nothing is drawn:
		one of the library may hold blocks that the circuit gets only with it.
	*/
	static caption_layout(part, outline = false) {
		const definition = Parts.types[part.type];
		if (definition.marker) return null;
		const anchor = typeof definition.caption === "function" ? definition.caption(part) : definition.caption ? definition.caption.slice() : Parts.offsets(part).length === 2 ? [2, -1.45] : [0, -0.8];
		if (Parts.momentary(part)) anchor[1] = -1.75;
		const point = this.at(Parts.place(part, anchor[0], anchor[1]));
		const upright = part.rotation % 2 === 1;
		const left = definition.aside ? point.x > this.at(Parts.middle(part)).x : part.rotation === 1;
		if (upright) point.x += left ? 6 : -6;
		const inside = this.#looked_into && definition.definition && !outline ? Insides.of(part) : null;
		const named = Boolean(inside) && this.#sight_of(inside) > 0.5;
		// With the name it begins at the box's corner.
		const align = upright || definition.aside ? (left ? "left" : "right") : named ? "left" : "center";
		return this.lay_caption(part, point, align, upright ? "beside" : "above", Boolean(definition.display), named ? part.id + "  ·  " + definition.label : part.id);
	}

	// A note's box on the board in grid units, { left, top, right, bottom }: its text as the board draws it, measured.
	static note_box(note) {
		const lines = note.text.split('\n');
		let width = 0;
		for (const line of lines) width = Math.max(width, this.#text_width(line));
		return { left: note.x, top: note.y, right: note.x + width / this.grid, bottom: note.y + lines.length * Circuit.note_line };
	}


	/////////// Helpers

	// How much of an inside of the sheet that this.view is of shows (Insides.sight).
	static #sight_of(place) {
		const { width, height } = this.#looked_into;
		return Insides.sight(place, this.view.zoom * place.scale, width, height);
	}

	// How far a world point is outside a part's box, along the axis on which it is farther, in world units; 0 in the box.
	static #distance_to_part(part, world) {
		const box = Parts.bounds(part);
		return Math.max(box.left * this.grid - world.x, world.x - box.right * this.grid, box.top * this.grid - world.y, world.y - box.bottom * this.grid, 0);
	}

	// A part's terminal nearest to a world point, within a fingertip: terminal_at's, or null.
	static #terminal_of(part, world) {
		const reach = 12 / this.view.zoom;
		let best = null;
		for (const [index, point] of Parts.terminals(part).entries()) {
			const distance = Math.hypot(point[0] * this.grid - world.x, point[1] * this.grid - world.y);
			if (distance <= reach && (!best || distance < best.distance)) best = { part: part, index: index, point: point, distance: distance };
		}
		return best;
	}

	// ---- planes ----

	// How large lines, dots and the texts in symbols are at this zoom, against the size that they would have if they grew as all else does (see the header).
	static #finer() {
		return this.view.zoom > this.#plain_zoom ? Math.pow(this.#plain_zoom / this.view.zoom, this.#slower) : 1;
	}

	// Whether any of a box can be seen, both in grid units.
	static #in_view(box, seen) {
		return box.right >= seen.left && box.left <= seen.right && box.bottom >= seen.top && box.top <= seen.bottom;
	}

	// The same of a path of points.
	static #path_in_view(points, seen) {
		let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
		for (const [x, y] of points) {
			left = Math.min(left, x);
			top = Math.min(top, y);
			right = Math.max(right, x);
			bottom = Math.max(bottom, y);
		}
		return this.#in_view({ left: left, top: top, right: right, bottom: bottom }, seen);
	}

	// A path through grid points, in world units, added to the present one.
	static #trace(context, points) {
		context.moveTo(points[0][0] * this.grid, points[0][1] * this.grid);
		for (let index = 1; index < points.length; index++) context.lineTo(points[index][0] * this.grid, points[index][1] * this.grid);
	}

	// The full scale of a scene's wire colours in volts with Voltages on, else null.
	static #scale_of({ live, compiled, voltage_scale }) {
		return live && compiled && typeof voltage_scale === "number" ? voltage_scale : null;
	}

	/*
		All of a sheet that grows with the zoom, as this.view has it: notes, wires, junctions, parts, the dots of the currents and what is inside its parts, which has its own such plane; and what is being drawn on it.
		alpha: how much of it shows.
	*/
	static #draw_plane(context, scene, alpha) {
		const { document: circuit, compiled, live, net = null, preview = {}, far = false } = scene;
		const seen = this.seen();
		this.use_world(context);
		context.globalAlpha = alpha;
		if (!far) this.#draw_notes(context, circuit, scene);
		if (net) this.#draw_net_wash(context, circuit, net, Boolean(scene.kept));
		this.#draw_wires(context, scene, seen, far);
		// Junctions where three or more connections meet, and open terminals (these only once compiled).
		if (scene.junctions && !far) this.#draw_junctions(context, scene.junctions, scene.idle ? this.colors.ink_faint : this.colors.ink_soft, Boolean(scene.kept));
		this.#draw_parts(context, scene, seen, far, alpha);
		// A signal's trail goes under what is inside the parts, which has its own, and through a part over that.
		if (scene.trail) this.#draw_trail(context, scene.trail.lines, false);
		for (const inside of scene.insides || []) this.#draw_inside(context, inside, scene, alpha);
		if (scene.trail) this.#draw_trail(context, scene.trail.lines, true);
		// Current dots, from the computed currents. What is inside a part hides those that are there, as a wire can go through its box.
		if (live && scene.settings.dots && !far) {
			const covered = [];
			for (const { place } of scene.insides || []) {
				const { scale, area } = place;
				if (this.#sight_of(place) > 0.5) covered.push({ left: place.x + scale * area.left, top: place.y + scale * area.top, right: place.x + scale * area.right, bottom: place.y + scale * area.bottom });
			}
			this.onto(context, "dots");
			context.globalAlpha = alpha;
			this.#draw_dots(context, circuit, compiled, live, scene, seen, covered);
		}

		// What is being drawn.
		this.onto(context, "over");
		if (preview.wire) {
			context.strokeStyle = this.colors.ink;
			context.lineWidth = this.#stroke * this.#finer();
			context.setLineDash([6, 5]);
			context.beginPath();
			this.#trace(context, preview.wire);
			context.stroke();
			context.setLineDash([]);
		}
		if (preview.ghost) this.#draw_part(context, preview.ghost, null, this.colors.ink, 0.55 * alpha, this.#border(preview.ghost, scene));
		this.onto(context, "under");
		context.globalAlpha = 1;
	}

	// Those lines of a signal's trail (Trail.js) that go through parts, or the others, on the sheet that this.view is of, thinner where that is small.
	static #draw_trail(context, lines, through) {
		const wanted = [];
		for (const line of lines)
			if (line.through === through) wanted.push(line);
		this.use_screen(context);
		this.draw_trail(context, wanted, Math.min(this.trail_width, this.#trail_share * this.grid * this.view.zoom));
		this.use_world(context);
	}

	// How a net is drawn that a grid point (key) is on, by what it carries: { color, state }, state 'X' for one of logic that is unknown, 'Z' for one that nothing drives, else another text or null.
	static #net_look(scene, key) {
		const { compiled, live, highlight } = scene;
		const look = { color: scene.idle ? this.colors.ink_faint : this.colors.ink_soft, state: null };
		const node = compiled ? compiled.node_of.get(key) : -1;
		const scale = this.#scale_of(scene);
		if (scale !== null) {
			// A wire of logic (roadmap step 6.3) with Voltages on: 1 in the color above 0 V, 0 in 0 V's, dashed while it is unknown and dotted while nothing drives it.
			const bits = live.signal(compiled.group_of.get(key));
			// A wire that nothing holds, at an input that floats, is drawn as one that nothing drives.
			const floats = live.floating.has(node);
			look.state = bits ? this.#signal_state(bits) : floats ? 'Z' : null;
			if (bits && bits.length === 1 && (look.state === '0' || look.state === '1')) look.color = look.state === '1' ? this.colors.voltage_positive : this.colors.ink_faint;
			if (node >= 0 && !bits && !floats) look.color = this.voltage_color(live.voltage(node), scale);
		}
		if (highlight && highlight.nodes.has(node)) look.color = this.colors[highlight.nodes.get(node)];
		return look;
	}

	// Wires, in their voltage's colour with Voltages on. far: all of one colour in one path.
	static #draw_wires(context, scene, seen, far) {
		const { document: circuit, compiled, net = null } = scene;
		const buses = this.#bus_wires(circuit, compiled);
		const finer = this.#finer();
		context.lineCap = "round";
		context.lineJoin = "round";
		const paths = new Map();
		for (const wire of circuit.wires) {
			if (!this.#path_in_view(wire.points, seen)) continue;
			const { color, state } = this.#net_look(scene, Circuit.key(wire.points[0][0], wire.points[0][1]));
			const selected = scene.selection.has(wire.id);
			const weight = (selected ? 1.8 : 1) * (buses.has(wire.id) ? this.#bus_weight : 1);
			if (far) {
				const look = weight + ' ' + color;
				if (!paths.has(look)) paths.set(look, { color: color, weight: weight, wires: [] });
				paths.get(look).wires.push(wire);
				continue;
			}
			this.piece(context);
			context.strokeStyle = selected || scene.hover === wire.id || (net && net.wires.has(wire.id)) ? this.colors.ink : color;
			context.lineWidth = this.#stroke * finer * weight;
			const dash = [];
			for (const length of state === 'X' ? this.#dashes.unknown : state === 'Z' ? this.#dashes.open : []) dash.push(length * finer);
			context.setLineDash(dash);
			context.beginPath();
			this.#trace(context, wire.points);
			context.stroke();
			context.setLineDash([]);
		}
		this.piece(context);
		for (const { color, weight, wires } of paths.values()) {
			context.strokeStyle = color;
			context.lineWidth = this.#stroke * weight;
			context.beginPath();
			for (const wire of wires) this.#trace(context, wire.points);
			context.stroke();
		}
	}

	// The parts' symbols. far: all but those that are marked in one path, without their texts.
	static #draw_parts(context, scene, seen, far, alpha) {
		const { document: circuit, compiled, live } = scene;
		if (far) this.#draw_outlines(context, scene, alpha);
		for (const part of circuit.parts) {
			const { color, mark } = this.#look_of(part, scene);
			if ((far && !mark && !(scene.trail && scene.trail.parts.has(part.id))) || !this.#in_view(Parts.bounds(part), seen)) continue;
			const reading = live ? live.readings.get(part.id) || null : null;
			this.piece(context);
			this.#draw_part(context, part, reading, color, alpha, this.#border(part, scene));
			if (compiled && compiled.logic) this.#draw_bridges(context, part, compiled, color);
		}
		this.piece(context);
	}

	// How a part of a sheet is drawn: { color, mark, faint, touched, selected }. color: its symbol's; mark: the token of the color that says what is wrong with it, or null; faint: whether it is not simulated, and no mark says so; touched: whether it is selected or under the pointer, which its color tells before anything else.
	static #look_of({ id }, { live, highlight, damaged, selection, hover, idle, unwired, trail }) {
		const issues = live ? live.issues.get(id) || [] : [];
		let mark = highlight ? highlight.parts.get(id) || null : null;
		if (issues.length || (damaged && damaged.has(id))) mark = "danger";
		const faint = idle || (!mark && Boolean(unwired && unwired.has(id)));
		const selected = selection.has(id);
		const touched = selected || hover === id;
		return { color: this.colors[touched || (!mark && trail && trail.parts.has(id)) ? "ink" : mark || this.#plain_ink(faint)], mark: mark, faint: faint, touched: touched, selected: selected };
	}

	// The token of the color of what nothing is said of. faint: whether it is not simulated.
	static #plain_ink(faint) {
		return faint ? "ink_faint" : "ink_soft";
	}

	// The lines of every symbol on a sheet, as one path, and those of what is not wired yet as another: what is left of them where they are a few pixels large. The borders with a color of their own lie over it.
	static #draw_outlines(context, scene, alpha) {
		const { document: circuit, kept, idle, unwired } = scene;
		const left_out = unwired && !idle ? Array.from(unwired.keys()).join(' ') : '';
		if (!kept.outlines || kept.outlines.left_out !== left_out) {
			const [plain, faint] = [[], []];
			for (const part of circuit.parts) (left_out && unwired.has(part.id) ? faint : plain).push(part);
			kept.outlines = { left_out: left_out, plain: this.#outlines(plain), faint: this.#outlines(faint) };
		}
		context.lineWidth = this.#stroke;
		context.lineCap = "round";
		context.lineJoin = "round";
		for (const [lines, faint] of [[kept.outlines.plain, idle], [kept.outlines.faint, true]]) {
			if (!lines.length) continue;
			context.strokeStyle = this.colors[this.#plain_ink(faint)];
			context.beginPath();
			for (const points of lines) this.#trace(context, points);
			context.stroke();
		}
		for (const part of circuit.parts) this.#draw_border(context, part, this.#border(part, scene), alpha);
	}

	// Those lines, each a list of grid points; a circle and an arc in short straight pieces.
	static #outlines(parts) {
		const lines = [];
		for (const part of parts)
			for (const { line, circle, arc } of Parts.types[part.type].symbol(part, null)) {
				const points = [];
				if (line) for (const [x, y] of line) points.push(Parts.place(part, x, y));
				if (circle || arc) {
					const [x, y, radius, from = 0, to = 2 * Math.PI] = circle || arc;
					const pieces = Math.max(3, Math.ceil(Math.abs(to - from) / (Math.PI / 5)));
					for (let piece = 0; piece <= pieces; piece++) {
						const angle = from + (to - from) * piece / pieces;
						points.push(Parts.place(part, x + radius * Math.cos(angle), y + radius * Math.sin(angle)));
					}
				}
				if (points.length > 1) lines.push(points);
			}
		return lines;
	}

	/*
		How the border of a block is drawn that has a color of its own (see the header), on the sheet that this.view is of: { color, width, share }, the width in world units, and how much of it shows; null for any other part. used: whether what is inside the block is in use.
	*/
	static #border(part, scene, used = false) {
		const own = Blocks.color_of(part);
		if (!own) return null;
		const { weight, screen, share, heavier, idle } = this.#border_look;
		const { mark, faint, touched, selected } = this.#look_of(part, scene);
		const [left, top, right, bottom] = Parts.types[part.type].room(part);
		const least = Math.min(screen / this.view.zoom, share * this.grid * Math.min(right - left, bottom - top));
		const width = Math.max(least, weight * this.#stroke * this.#finer());
		const plain = !touched && !used;
		return { color: mark && plain ? this.colors[mark] : this.picked(own), width: selected || used ? heavier * width : width, share: faint && plain ? idle : 1 };
	}

	// Such a border, or nothing for null. The context is in world units.
	static #draw_border(context, part, border, alpha) {
		if (!border) return;
		const [left, top, right, bottom] = Parts.types[part.type].room(part);
		const [x, y] = Parts.place(part, left, top);
		const [across, down] = Parts.place(part, right, bottom);
		context.save();
		context.globalAlpha = alpha * border.share;
		context.strokeStyle = border.color;
		context.lineWidth = border.width;
		context.lineJoin = "round";
		context.strokeRect(Math.min(x, across) * this.grid, Math.min(y, down) * this.grid, Math.abs(across - x) * this.grid, Math.abs(down - y) * this.grid);
		context.restore();
	}

	/*
		What is inside a part of the sheet that this.view is of, as far as its zoom lets it be seen (Insides.sight): its ground, in the room that the part's symbol has for it, its plane, the links from the pins, and
		the names that its box has no place for any more. outside: the scene around it.
	*/
	static #draw_inside(context, { part, place, scene }, outside, alpha) {
		const outer = this.view;
		const inner = Insides.view(place, outer);
		const share = this.#sight_of(place) * alpha;
		if (share <= 0) return;
		const finer = this.#finer();
		const framed = Boolean(Parts.types[part.type].definition);
		const border = this.#border(part, outside, scene.used);
		this.view = inner;
		const [near, far] = [this.at([place.area.left, place.area.top]), this.at([place.area.right, place.area.bottom])];
		// Off the middle of the outline around it, which stays whole.
		const outline = (border ? border.width : this.#stroke * finer) * outer.zoom;
		const off = framed ? outline / 2 : 0;
		this.paint_background(context, { left: near.x + off, top: near.y + off, right: far.x - off, bottom: far.y - off }, share);
		this.#draw_plane(context, scene, share);
		this.#draw_links(context, part, place, scene, outside, share);
		if (scene.trail) {
			const lines = [];
			for (const { port, points } of place.links)
				if (scene.trail.ports.has(port)) lines.push({ points: scene.trail.ports.get(port) ? points : points.toReversed(), dashed: false, through: false });
			this.#draw_trail(context, lines, false);
		}
		this.view = outer;
		this.#draw_pin_names(context, part, share, border ? (outline - this.#stroke * finer * outer.zoom) / 2 : 0, this.#look_of(part, outside).faint);
		// The outline of the sheet in use.
		if (framed && scene.used && !border) {
			this.use_screen(context);
			context.globalAlpha = alpha;
			context.strokeStyle = this.colors.ink;
			context.lineWidth = outline;
			context.strokeRect(near.x, near.y, far.x - near.x, far.y - near.y);
		}
		this.use_world(context);
		this.#draw_border(context, part, border, alpha);
	}

	// The lines from the ends of a part's leads to the ports of its inside, in their nets' looks, with the dots of what flows into the pins. this.view is the inside's.
	static #draw_links(context, part, place, scene, outside, alpha) {
		const { settings } = scene;
		const reading = outside.live ? outside.live.readings.get(part.id) || null : null;
		const finer = this.#finer();
		this.use_world(context);
		context.globalAlpha = alpha;
		for (const { terminal, port, points } of place.links) {
			const at = Circuit.part(scene.document, port);
			const { color, state } = this.#net_look(scene, Circuit.key(at.x, at.y));
			const dash = [];
			for (const length of state === 'X' ? this.#dashes.unknown : state === 'Z' ? this.#dashes.open : []) dash.push(length * finer);
			context.strokeStyle = color;
			context.lineWidth = this.#stroke * finer;
			context.setLineDash(dash);
			context.beginPath();
			this.#trace(context, points);
			context.stroke();
			context.setLineDash([]);
			// They move as those on the pin's lead do, a square of this sheet for one of that.
			if (!reading || !reading.terminals || !settings.dots || scene.far || reading.terminals[terminal] === null) continue;
			this.onto(context, "dots");
			context.save();
			context.fillStyle = this.colors.ink;
			this.dotted(context, this.colors.ink, this.#dot * finer);
			this.#dots_of(context, outside, points, 'p' + part.id + '/' + terminal, reading.terminals[terminal], 0);
			context.restore();
			this.onto(context, "under");
		}
		context.globalAlpha = 1;
	}

	// The names of a part's pins outside of its box, each beside its lead, where they leave the inside its room: of a part whose symbol has names at them. further: how many pixels its border reaches out further than a symbol's line; faint: whether it is not simulated. this.view is that of the sheet that the part is on.
	static #draw_pin_names(context, part, alpha, further, faint) {
		const type = Parts.types[part.type];
		if (!type.names_pins) return;
		const size = Math.min(this.#pin_size, 10 * this.view.zoom);
		const names = Parts.pin_names(part);
		this.use_screen(context);
		context.globalAlpha = alpha;
		context.font = "600 " + size + "px " + this.fonts.sans;
		context.textBaseline = "middle";
		context.fillStyle = this.colors[this.#plain_ink(faint)];
		const gap = size * 0.45;
		for (const { terminal, points } of type.leads(part)) {
			const root = this.at(Parts.place(part, ...points[points.length - 1]));
			const [across, down] = Parts.outward(part, terminal);
			// Under a level lead, on the left of one that stands: a chip has the pin's number on the other side.
			context.textAlign = across > 0 ? "left" : "right";
			if (across) context.fillText(names[terminal], root.x + across * (gap + further), root.y + size * 0.9);
			else context.fillText(names[terminal], root.x - gap, root.y + down * (size + further));
		}
		context.globalAlpha = 1;
	}

	/*
		What of a sheet keeps its size on the screen, as this.view has it: captions, readings, probes, badges and the marks of the tools; then that of what is inside its parts and can be taken hold of.
		room: the box on the screen that a caption has to stay in while it is small, its part's around it, or null.
	*/
	static #draw_marks(context, scene, room) {
		const { document: circuit, compiled, live, net = null, preview = {} } = scene;
		const damaged = scene.damaged || new Map();
		const seen = this.seen();
		// A caption can be far wider than its part, which is then out of sight before it is.
		const wide = this.seen(this.#widest_caption);
		const left_out = this.#leave_out(circuit, scene, room, wide);
		this.use_screen(context);
		// The connections only the breadboard has.
		for (const line of scene.missing || []) this.dashed(context, this.at(line.from), this.at(line.to), net && net.dashed === line.net ? this.colors.ink : this.colors.ink_soft, 1.2);
		for (const part of circuit.parts) {
			if (!this.#in_view(Parts.bounds(part), wide)) continue;
			this.piece(context);
			this.#draw_caption(context, part, left_out, scene);
		}
		this.piece(context);
		// The part being placed shows the name and value it will get.
		if (preview.ghost) this.#draw_caption(context, preview.ghost, new Map());
		if (compiled && live && scene.settings.voltages) this.#draw_voltages(context, circuit, compiled, live, room, seen);
		this.draw_probes(context, scene, (probe) => Circuit.probe_place(circuit, probe));
		for (const part of circuit.parts) {
			const issues = live ? live.issues.get(part.id) || [] : [];
			if (!issues.length && !damaged.has(part.id)) continue;
			const box = Parts.bounds(part);
			this.badge(context, this.at([box.right, box.top]), damaged.has(part.id) ? '×' : '!');
		}
		if (scene.idle && room) this.#draw_idle(context, room);
		for (const { part, place, scene: inner } of scene.insides || []) {
			if (!inner.held) continue;
			const outer = this.view;
			this.view = Insides.view(place, outer);
			const [near, far] = [this.at([place.area.left, place.area.top]), this.at([place.area.right, place.area.bottom])];
			this.#draw_marks(context, inner, { left: near.x, top: near.y, right: far.x, bottom: far.y });
			this.view = outer;
		}
		if (scene.measure) this.draw_measure(context, scene.measure, (point) => this.at(point), (part) => {
			const box = Parts.bounds(part);
			return this.at([(box.left + box.right) / 2, box.bottom]);
		});
		if (net) this.draw_net_marks(context, net.pins, net.at, net.text);
		this.#draw_wire_marks(context, preview);
		this.draw_probe_preview(context, preview);
		if (preview.marquee) this.draw_marquee(context, preview.marquee);
		if (preview.area) this.draw_area(context, preview.area);
	}

	// Says of an inside that nothing in it is simulated, in the lower left corner of its room on the screen, where that has the space. Once the corner is out of sight, the path over the boards says it (App's #render_path).
	static #draw_idle(context, { left, right, bottom }) {
		context.font = "10.5px " + this.fonts.sans;
		const text = "not simulated";
		if (context.measureText(text).width + 16 > right - left) return;
		context.textAlign = "left";
		context.textBaseline = "bottom";
		context.fillStyle = this.colors.ink_faint;
		context.fillText(text, left + 8, bottom - 6);
	}

	// ---- parts ----

	// Context in the part's own frame: grid units, flipped (when the part is) and rotated, as Parts.place places a point.
	static #part_frame(context, part) {
		const scale = this.ratio * this.view.zoom * this.grid;
		const turns = ((part.rotation % 4) + 4) % 4;
		const cos = [1, 0, -1, 0][turns];
		const sin = [0, 1, 0, -1][turns];
		const mirror = part.flip ? -1 : 1;
		context.setTransform(scale * cos * mirror, scale * sin * mirror, -scale * sin, scale * cos, this.ratio * (this.view.x + this.view.zoom * this.grid * part.x), this.ratio * (this.view.y + this.view.zoom * this.grid * part.y));
	}

	// One part's symbol. border: what #border says of it.
	static #draw_part(context, part, reading, color, alpha, border = null) {
		const definition = Parts.types[part.type];
		const finer = this.#finer();
		const stroke = this.#stroke * finer / this.grid;
		context.save();
		context.globalAlpha = alpha;
		this.#part_frame(context, part);
		context.strokeStyle = color;
		context.fillStyle = color;
		context.lineWidth = stroke;
		context.lineCap = "round";
		context.lineJoin = "round";
		const texts = [];
		for (const shape of definition.symbol(part, reading)) {
			if (shape.glow) {
				if (shape.strength <= 0) continue;
				const [cx, cy, radius] = shape.glow;
				// A light's own color, or a token's name (a logic LED's).
				const light = this.colors[shape.color] || shape.color;
				const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
				gradient.addColorStop(0, light);
				gradient.addColorStop(1, light + "00");
				context.save();
				context.globalAlpha = alpha * shape.strength;
				context.fillStyle = gradient;
				context.beginPath();
				context.arc(cx, cy, radius, 0, 2 * Math.PI);
				context.fill();
				context.restore();
				continue;
			}
			// A border in a color of its own comes over the rest.
			if (border && shape.color) continue;
			context.strokeStyle = shape.tone ? this.colors[shape.tone] : color;
			context.lineWidth = stroke * (shape.weight || 1);
			context.setLineDash(shape.dotted ? this.#dots : []);
			if (shape.line) {
				context.beginPath();
				shape.line.forEach((point, index) => {
					if (index === 0) context.moveTo(point[0], point[1]);
					else context.lineTo(point[0], point[1]);
				});
				context.stroke();
				continue;
			}
			if (shape.circle) {
				context.beginPath();
				context.arc(shape.circle[0], shape.circle[1], shape.circle[2], 0, 2 * Math.PI);
				context.stroke();
				continue;
			}
			if (shape.arc) {
				context.beginPath();
				context.arc(shape.arc[0], shape.arc[1], shape.arc[2], shape.arc[3], shape.arc[4]);
				context.stroke();
				continue;
			}
			if (shape.text || shape.wave || shape.name !== undefined) texts.push(shape);
		}
		context.strokeStyle = color;
		context.setLineDash([]);
		// Text and waveform glyphs stay upright and readable: drawn at their place (Parts.place), neither rotated nor mirrored.
		for (const shape of texts) {
			const center = shape.wave ? [2, 0] : shape.at;
			const [gx, gy] = Parts.place(part, center[0], center[1]);
			const scale = this.ratio * this.view.zoom;
			const x = this.ratio * (this.view.x + this.view.zoom * this.grid * gx);
			const y = this.ratio * (this.view.y + this.view.zoom * this.grid * gy);
			// A name runs along the frame's x axis: level, or turned a quarter to read upward where that axis is upright.
			if (shape.name !== undefined) {
				const upright = Parts.place(part, center[0] + 1, center[1])[0] === gx;
				if (upright) context.setTransform(0, -scale, scale, 0, x, y);
				else context.setTransform(scale, 0, 0, scale, x, y);
				context.font = "600 " + Parts.name_size * this.grid + "px " + this.fonts.mono;
				context.textAlign = "center";
				context.textBaseline = "middle";
				context.fillText(shape.name, 0, 0.5);
				continue;
			}
			context.setTransform(scale, 0, 0, scale, x, y);
			context.lineWidth = this.#stroke * 0.85 * finer;
			if (shape.text) {
				context.font = "600 " + (shape.size || 13) * finer + "px " + (shape.mono ? this.fonts.mono : this.fonts.sans);
				context.textAlign = "center";
				context.textBaseline = "middle";
				context.fillStyle = shape.tone ? this.colors[shape.tone] : color;
				context.fillText(shape.text, 0, 0.5);
				context.fillStyle = color;
				continue;
			}
			context.beginPath();
			if (shape.wave === "pulse") {
				const points = [[-10, 6], [-5, 6], [-5, -6], [5, -6], [5, 6], [10, 6]];
				points.forEach((point, index) => {
					if (index === 0) context.moveTo(point[0], point[1]);
					else context.lineTo(point[0], point[1]);
				});
			}
			// A generator's square and triangle (roadmap step 3.2): one period each, then its start again.
			if (shape.wave === "square" || shape.wave === "triangle") {
				const points = shape.wave === "square" ? [[-10, 6], [-10, -6], [0, -6], [0, 6], [10, 6], [10, -6]] : [[-10, 6], [-5, -6], [0, 6], [5, -6], [10, 6]];
				points.forEach((point, index) => {
					if (index === 0) context.moveTo(point[0], point[1]);
					else context.lineTo(point[0], point[1]);
				});
			}
			if (shape.wave === "sine") {
				for (let step = 0; step <= 24; step++) {
					const x = -10 + 20 * step / 24;
					const y = -6 * Math.sin(2 * Math.PI * step / 24);
					if (step === 0) context.moveTo(x, y);
					else context.lineTo(x, y);
				}
			}
			context.stroke();
		}
		context.restore();
		this.#draw_border(context, part, border, alpha);
	}

	// The ids of a sheet's wires that are buses, kept through a drag, when nothing is compiled.
	static #bus_wires(circuit, compiled) {
		const path = circuit.path || '';
		const known = this.#buses.get(path);
		if (known && (!compiled || known.compiled === compiled)) return known.wires;
		const wires = new Set();
		if (!compiled) return wires;
		for (const wire of circuit.wires) {
			const signal = compiled.signals.get(compiled.group_of.get(Circuit.key(wire.points[0][0], wire.points[0][1])));
			if (signal && signal.width > 1) wires.add(wire.id);
		}
		if (this.#buses.size > 500) this.#buses.clear();
		this.#buses.set(path, { compiled: compiled, wires: wires });
		return wires;
	}

	// How a wire of logic is drawn, by its bits: 'Z' when nothing drives any of them, 'X' when one is unknown, else its value, '0', '1' or, for a bus, "known".
	static #signal_state(bits) {
		let open = 0;
		let unknown = false;
		for (const bit of bits) {
			const digit = Buses.digit(bit);
			if (digit === 'Z') open++;
			if (digit === 'X' || digit === 'Z') unknown = true;
			else if (bits.length === 1) return digit;
		}
		return open === bits.length ? 'Z' : unknown ? 'X' : "known";
	}

	// Where a gate-level part's pin meets a net with a voltage (roadmap step 6.5): a small diamond on its lead, for the bridge there that reads the voltage or drives it.
	static #draw_bridges(context, part, compiled, color) {
		const pins = compiled.logic.pins.get(part.id);
		if (!pins) return;
		const size = this.#bridge * this.grid;
		for (const lead of Parts.types[part.type].leads(part)) {
			const pin = pins[lead.terminal];
			let bridged = false;
			for (const id of pin.bridges)
				if (id !== null) bridged = true;
			if (!bridged) continue;
			const [from, to] = [lead.points[0], lead.points[1]];
			const [x, y] = Parts.place(part, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
			context.beginPath();
			context.moveTo(x * this.grid - size, y * this.grid);
			context.lineTo(x * this.grid, y * this.grid - size);
			context.lineTo(x * this.grid + size, y * this.grid);
			context.lineTo(x * this.grid, y * this.grid + size);
			context.closePath();
			context.fillStyle = this.colors.well;
			context.fill();
			context.strokeStyle = color;
			context.lineWidth = this.#stroke * 0.8 * this.#finer();
			context.stroke();
		}
	}

	// How wide the wash under a wire is, in world units. inside: whether on what is inside a part.
	static #wash_width(inside) {
		const least = this.#net_wash / this.view.zoom;
		return Math.max(this.#stroke * 6 * this.#finer(), inside ? Math.min(least, this.#wash_inside * this.grid) : least);
	}

	// The touched net's wash, under the wires: one path, so where its wires meet the wash is no darker.
	static #draw_net_wash(context, circuit, net, inside) {
		context.strokeStyle = this.colors.accent_wash;
		context.lineWidth = this.#wash_width(inside);
		context.lineCap = "round";
		context.lineJoin = "round";
		context.beginPath();
		for (const wire of circuit.wires)
			if (net.wires.has(wire.id)) this.#trace(context, wire.points);
		context.stroke();
	}

	// While wiring: a dot where the next leg of the wire being drawn starts, a ring where it would start or end on a terminal or a wire, and the keyboard's cursor.
	static #draw_wire_marks(context, preview) {
		context.strokeStyle = this.colors.ink;
		context.fillStyle = this.colors.ink;
		if (preview.anchor) {
			const point = this.to_screen({ x: preview.anchor[0] * this.grid, y: preview.anchor[1] * this.grid });
			context.beginPath();
			context.arc(point.x, point.y, 3, 0, 2 * Math.PI);
			context.fill();
		}
		if (preview.target) {
			const point = this.at(preview.target.point);
			context.lineWidth = 2;
			context.beginPath();
			context.arc(point.x, point.y, this.ring + 2, 0, 2 * Math.PI);
			context.stroke();
		}
		if (preview.cursor) this.draw_cursor(context, preview.cursor);
	}

	// Junction dots and open ends, by the connection rules (Circuit.junctions). Zoomed out, they keep a size the eye can find, but for those of an inside, whose wires are as close as they are drawn.
	static #draw_junctions(context, junctions, color, inside) {
		const { dots, open } = junctions;
		const least = this.#junction_screen / this.view.zoom;
		const radius = Math.max(this.#junction * this.#finer(), inside ? Math.min(least, 1.6 * this.#junction) : least);
		context.fillStyle = color;
		for (const [x, y] of dots) {
			context.beginPath();
			context.arc(x * this.grid, y * this.grid, radius, 0, 2 * Math.PI);
			context.fill();
		}
		context.strokeStyle = this.colors.warn;
		context.lineWidth = this.#stroke * this.#finer();
		for (const [x, y] of open) {
			context.beginPath();
			context.arc(x * this.grid, y * this.grid, radius + 1, 0, 2 * Math.PI);
			context.stroke();
		}
	}

	/*
		Dots one grid square apart, moving the way of the conventional current (Dots.js). A segment whose current is not determined
		shows no dots. Where the device asks for less motion (the scene's arrows) arrowheads that stand still take their place (Arrows.js).
		covered: the boxes that something lies over, in grid units.
	*/
	static #draw_dots(context, circuit, compiled, live, scene, seen, covered) {
		context.save();
		context.fillStyle = this.colors.ink;
		this.dotted(context, this.colors.ink, this.#dot * this.#finer());
		for (let index = 0; index < compiled.segments.length; index++) {
			const { from, to } = compiled.segments[index];
			const flow = live.flows.get(index);
			if (flow && flow.determined && this.#path_in_view([from, to], seen)) this.#dots_of(context, scene, [from, to], 's' + index, flow.current, 0, covered);
		}
		// Through a part: on its two leads, with the phase carried across its body, so the flow reads as one.
		for (const part of circuit.parts) {
			const reading = live.readings.get(part.id);
			const definition = Parts.types[part.type];
			if (!reading || !this.#in_view(Parts.bounds(part), seen)) continue;
			// A part of more terminals: along each lead, from its terminal into the symbol, with the current into that terminal (Parts.leads).
			if (reading.terminals && definition.leads) {
				for (const lead of definition.leads(part)) {
					const path = [];
					for (const [x, y] of lead.points) path.push(Parts.place(part, x, y));
					this.#dots_of(context, scene, path, 'p' + part.id + '/' + lead.terminal, reading.terminals[lead.terminal], 0, covered);
				}
				continue;
			}
			const body = definition.body;
			if (!body) continue;
			this.#dots_of(context, scene, [Parts.place(part, 0, 0), Parts.place(part, body[0], 0)], 'p' + part.id, reading.current, 0, covered);
			this.#dots_of(context, scene, [Parts.place(part, body[1], 0), Parts.place(part, 4, 0)], 'p' + part.id, reading.current, body[1], covered);
		}
		context.restore();
	}

	// Draws one current's dots, or its arrowhead, along a path of grid points, as #draw_dots has set the context for them. key: its own in the scene's phases and arrows; past: how much of its way is behind it as the path begins; covered: see #draw_dots.
	static #dots_of(context, { phases, arrows, settings }, path, key, current, past, covered = []) {
		if (!arrows) {
			if (Math.abs(current) >= 1e-15) this.dots_along(context, path, (phases.get(key) || 0) - past, covered);
			return;
		}
		const { arrow } = arrows.get(key) || { arrow: Arrows.of(current, current, settings) };
		if (arrow) this.arrows_along(context, path, arrow.way, this.#dot * this.#finer() * arrow.size, covered);
	}

	/*
		Finds a sheet's captions that have no room among the others (see the header), and keeps and returns them. The names take theirs first, in this order: that
		of the value being edited, the selected parts', the one under the pointer, the instruments' with their displays, those
		that a person gave, then the ones like R1; among equals the larger part's first. Then the values do, but those of the
		first three with their names. room: the box on the screen that they have to be in, for a sheet that is inside a part, or null. wide: where a part has to be for its caption to be seen, in grid units.
	*/
	static #leave_out(circuit, scene, room, wide) {
		const left_out = new Map();
		this.#left_out.set(circuit.path || '', left_out);
		if (this.view.zoom >= this.#crowded_zoom) return left_out;
		const captions = [];
		for (const part of circuit.parts) {
			const box = Parts.bounds(part);
			const layout = this.#in_view(box, wide) ? this.caption_layout(part) : null;
			if (!layout) continue;
			const { prefix } = Parts.types[part.type];
			const numbered = part.id.startsWith(prefix) && /^\d+$/.test(part.id.slice(prefix.length));
			let turn = layout.display ? 3 : numbered ? 5 : 4;
			if (scene.editing_value && scene.editing_value.part === part.id) turn = 0;
			else if (scene.selection.has(part.id)) turn = 1;
			else if (scene.hover === part.id) turn = 2;
			captions.push({ part: part, layout: layout, turn: turn, area: (box.right - box.left) * (box.bottom - box.top) });
		}
		captions.sort((one, other) => one.turn - other.turn || other.area - one.area);
		const half = this.caption_size / 2;
		const box_of = ({ left, right, y }) => ({ left: left - 2, top: y - half, right: right + 2, bottom: y + half });
		for (const { part, layout, turn } of captions) {
			const boxes = [box_of(layout.id)];
			if (turn < 3 && layout.value) boxes.push(box_of(layout.value));
			const display = layout.display ? Parts.display(part, scene.live ? scene.live.readings.get(part.id) || null : null) : null;
			if (display) {
				// Every letter of the captions' font is as wide as the id's.
				const width = display.length * (layout.id.right - layout.id.left) / layout.id.text.length + 8;
				const left = layout.align === "left" ? layout.x - 4 : layout.align === "right" ? layout.x + 4 - width : layout.x - width / 2;
				boxes.push({ left: left, top: layout.display.y - 7.5, right: left + width, bottom: layout.display.y + 7.5 });
			}
			if (!this.#take_room(boxes, room)) left_out.set(part.id, "caption");
		}
		for (const { part, layout, turn } of captions)
			if (turn > 2 && layout.value && !left_out.has(part.id) && !this.#take_room([box_of(layout.value)], room)) left_out.set(part.id, "value");
		return left_out;
	}

	// Takes the room of boxes on the screen, { left, top, right, bottom }, unless a part of it was taken before, or one is not whole in room, where that is given; returns whether it did.
	static #take_room(boxes, room) {
		for (const box of boxes) {
			if (room && (box.left < room.left || box.right > room.right || box.top < room.top || box.bottom > room.bottom)) return false;
			for (const other of this.#taken)
				if (box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top) return false;
		}
		this.#taken.push(...boxes);
		return true;
	}

	// A part's caption as it shows: caption_layout's without what has no room (left_out: its sheet's, #leave_out), or null where nothing of it shows.
	static #caption(part, left_out, outline = false) {
		const missing = left_out.get(part.id);
		if (missing === "caption") return null;
		const layout = this.caption_layout(part, outline);
		if (missing === "value") layout.value = null;
		return layout;
	}

	/*
		A part's id and value beside it (#caption). Ground, net labels and power symbols have none: their symbol
		says it all. The piece of the value under the pointer (scene.hover_value) is drawn in ink and underlined, as a
		tap edits it; the one the value editor edits is left to the editor, which covers it. scene: null for the part that is being placed.
	*/
	static #draw_caption(context, part, left_out, scene = null) {
		const layout = this.#caption(part, left_out, !scene);
		if (!layout) return;
		const reading = scene && scene.live ? scene.live.readings.get(part.id) || null : null;
		const display = layout.display ? Parts.display(part, reading) : null;
		if (display) this.draw_display(context, display, layout.align, layout.x, layout.display.y);
		const hover = scene && scene.hover_value && scene.hover_value.part === part.id ? scene.hover_value.key : null;
		const editing = scene && scene.editing_value && scene.editing_value.part === part.id;
		const plain = this.colors[this.#plain_ink(Boolean(scene) && this.#look_of(part, scene).faint)];
		this.draw_caption_lines(context, layout, { id: scene && scene.selection.has(part.id) ? this.colors.ink : plain, value: plain, hover: this.colors.ink }, editing ? null : hover);
	}

	// The voltage of every net that has a wire in view, or the value of one of logic, at the wire's start.
	static #draw_voltages(context, circuit, compiled, live, room, seen) {
		const told = new Set();
		context.font = "10.5px " + this.fonts.mono;
		context.textAlign = "left";
		context.textBaseline = "bottom";
		for (const wire of circuit.wires) {
			const key = Circuit.key(wire.points[0][0], wire.points[0][1]);
			const node = compiled.node_of.get(key);
			const group = compiled.group_of.get(key);
			// A net of logic or a bus has its value (roadmap step 6.3).
			const bits = live.signal(group);
			const net = bits ? group : node;
			if (net === undefined || (!bits && net < 1) || told.has(net) || !this.#path_in_view(wire.points, seen)) continue;
			told.add(net);
			const point = this.to_screen({ x: wire.points[0][0] * this.grid, y: wire.points[0][1] * this.grid });
			const text = bits ? Buses.format(bits) : live.floating.has(node) ? "floats" : Units.readout(live.voltage(node), "volt", 3);
			if (this.view.zoom < this.#crowded_zoom) {
				// A voltage takes the room of the longest one, so that its neighbours do not come and go as it changes.
				const { width } = context.measureText(bits ? text : "−0.00 mV");
				if (!this.#take_room([{ left: point.x + 2, top: point.y - 17, right: point.x + width + 8, bottom: point.y - 2 }], room)) continue;
			}
			this.piece(context);
			this.pill(context, text, point.x + 5, point.y - 4, this.colors.ink_soft);
		}
	}

	// Notes, under the circuit: the selected one in ink with a dashed outline, the one under the pointer in ink.
	static #draw_notes(context, circuit, scene) {
		if (!circuit.notes.length) return;
		const size = Circuit.note_size * this.grid;
		const line = Circuit.note_line * this.grid;
		context.font = size + "px " + this.fonts.sans;
		context.textAlign = "left";
		context.textBaseline = "top";
		for (const note of circuit.notes) {
			const selected = scene.selection.has(note.id);
			context.fillStyle = selected || scene.hover === note.id ? this.colors.ink : this.colors.ink_soft;
			note.text.split('\n').forEach((text, index) => context.fillText(text, note.x * this.grid, note.y * this.grid + index * line + (line - size) / 2));
			if (!selected) continue;
			const box = this.note_box(note);
			const pad = this.#note_pad;
			context.strokeStyle = this.colors.ink;
			context.lineWidth = 1 / this.view.zoom;
			context.setLineDash([4 / this.view.zoom, 3 / this.view.zoom]);
			context.strokeRect(box.left * this.grid - pad, box.top * this.grid - pad, (box.right - box.left) * this.grid + pad * 2, (box.bottom - box.top) * this.grid + pad * 2);
			context.setLineDash([]);
		}
	}

	// A line of note text's width in world units, in the font the board draws notes with, measured once.
	static #text_width(text) {
		const font = Circuit.note_size * this.grid + "px " + this.fonts.sans;
		const key = font + '\n' + text;
		if (!this.#widths.has(key)) {
			if (this.#widths.size > 2000) this.#widths.clear();
			const context = this.context;
			context.save();
			context.font = font;
			this.#widths.set(key, context.measureText(text).width);
			context.restore();
		}
		return this.#widths.get(key);
	}
}
