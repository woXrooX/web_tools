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
	(Parts.lead_clip), a power probe in the middle of its part (Parts.middle), one of a motor's shaft on its rim (Circuit.shaft_place). probe_at finds each where it is drawn, either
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
*/
class Board extends Camera {
	/////////////////////////// Static

	/////////// Variables

	static view = { x: 120, y: 120, zoom: 1 };

	// World units: wire and symbol stroke widths, dot radius, junction radius.
	static #stroke = 1.6;
	static #dot = 2.4;
	static #junction = 3.2;
	// Screen pixels: the smallest junction dot, and the touched net's wash at least.
	static #junction_screen = 2.6;
	static #net_wash = 9;
	// The zoom below which a caption shows only where it has room; the captions that have none, by their part's id: "caption", or "value" when only that is left out; and the boxes on the screen that texts have taken (#take_room).
	static #crowded_zoom = 0.5;
	static #left_out = new Map();
	static #taken = [];
	// Wires of logic (roadmap step 6.3): how much thicker a bus is, and the dashes, in world units, of a wire that is unknown and of one that nothing drives. A symbol's dots, in grid squares, and half the width of a bridge's diamond (roadmap step 6.5).
	static #bus_weight = 2.2;
	static #dashes = { unknown: [7, 5], open: [0.1, 5] };
	static #dots = [0.01, 0.2];
	static #bridge = 0.2;
	// The wires that are buses, by the compile they were found in.
	static #buses = new Set();
	static #buses_of = null;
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
	*/
	static fit(circuit, free) {
		const box = this.box(circuit);
		this.show_box(box, free, 3);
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
			this.show_box(box, free, 3);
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
		from errors and warnings. A part over an absolute maximum rating, or damaged by one (damaged: Map(part id -> its damage)), is drawn in the danger colour. junctions:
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
	*/
	static draw(scene) {
		const context = this.context;
		this.paint_background(context);
		const circuit = scene.document;
		const compiled = scene.compiled;
		const live = scene.live;
		const highlight = scene.highlight || { parts: new Map(), nodes: new Map() };
		const net = scene.net || null;
		const damaged = scene.damaged || new Map();

		this.use_world(context);
		this.#draw_notes(context, circuit, scene);
		if (net) this.#draw_net_wash(context, circuit, net);
		// Wires, in their voltage's colour with Voltages on.
		const scale = live && compiled && typeof scene.voltage_scale === "number" ? scene.voltage_scale : null;
		if (compiled) this.#note_buses(circuit, compiled);
		for (const wire of circuit.wires) {
			const key = Circuit.key(wire.points[0][0], wire.points[0][1]);
			const node = compiled ? compiled.node_of.get(key) : -1;
			let color = this.colors.ink_soft;
			// A wire of logic (roadmap step 6.3) with Voltages on: 1 in the color above 0 V, 0 in 0 V's, dashed while it is unknown and dotted while nothing drives it.
			const bits = scale !== null ? live.signal(compiled.group_of.get(key)) : null;
			// A wire that nothing holds, at an input that floats, is drawn as one that nothing drives.
			const floats = scale !== null && live.floating.has(node);
			const state = bits ? this.#signal_state(bits) : floats ? 'Z' : null;
			if (bits && bits.length === 1 && (state === '0' || state === '1')) color = state === '1' ? this.colors.voltage_positive : this.colors.ink_faint;
			if (scale !== null && node >= 0 && !bits && !floats) color = this.voltage_color(live.voltage(node), scale);
			if (highlight.nodes.has(node)) color = this.colors[highlight.nodes.get(node)];
			if (net && net.wires.has(wire.id)) color = this.colors.ink;
			if (scene.hover === wire.id) color = this.colors.ink;
			if (scene.selection.has(wire.id)) color = this.colors.ink;
			context.strokeStyle = color;
			context.lineWidth = (scene.selection.has(wire.id) ? this.#stroke * 1.8 : this.#stroke) * (this.#buses.has(wire.id) ? this.#bus_weight : 1);
			context.lineCap = "round";
			context.lineJoin = "round";
			context.setLineDash(state === 'X' ? this.#dashes.unknown : state === 'Z' ? this.#dashes.open : []);
			context.beginPath();
			wire.points.forEach((point, index) => {
				const x = point[0] * this.grid;
				const y = point[1] * this.grid;
				if (index === 0) context.moveTo(x, y);
				else context.lineTo(x, y);
			});
			context.stroke();
			context.setLineDash([]);
		}
		// Junctions where three or more connections meet, and open terminals (these only once compiled).
		if (scene.junctions) this.#draw_junctions(context, scene.junctions);

		// Parts.
		for (const part of circuit.parts) {
			const reading = live ? live.readings.get(part.id) || null : null;
			const issues = live ? live.issues.get(part.id) || [] : [];
			let color = this.colors.ink_soft;
			if (highlight.parts.has(part.id)) color = this.colors[highlight.parts.get(part.id)];
			if (issues.length || damaged.has(part.id)) color = this.colors.danger;
			if (scene.hover === part.id) color = this.colors.ink;
			if (scene.selection.has(part.id)) color = this.colors.ink;
			this.#draw_part(context, part, reading, color, 1);
			if (compiled && compiled.logic) this.#draw_bridges(context, part, compiled, color);
		}

		// Current dots, from the computed currents.
		if (live && scene.settings.dots) this.#draw_dots(context, circuit, compiled, live, scene);

		// Previews.
		const preview = scene.preview || {};
		if (preview.wire) {
			context.strokeStyle = this.colors.ink;
			context.lineWidth = this.#stroke;
			context.setLineDash([6, 5]);
			context.beginPath();
			preview.wire.forEach((point, index) => {
				if (index === 0) context.moveTo(point[0] * this.grid, point[1] * this.grid);
				else context.lineTo(point[0] * this.grid, point[1] * this.grid);
			});
			context.stroke();
			context.setLineDash([]);
		}
		if (preview.ghost) this.#draw_part(context, preview.ghost, null, this.colors.ink, 0.55);

		// Screen-space layer: labels, probes, selection boxes, marquee.
		this.use_screen(context);
		// The connections only the breadboard has.
		for (const line of scene.missing || []) this.dashed(context, this.at(line.from), this.at(line.to), net && net.dashed === line.net ? this.colors.ink : this.colors.ink_soft, 1.2);
		this.#leave_out(circuit.parts, scene);
		for (const part of circuit.parts) this.#draw_caption(context, part, scene.selection.has(part.id), scene);
		// The part being placed shows the name and value it will get.
		if (preview.ghost) this.#draw_caption(context, preview.ghost, false);
		if (compiled && live && scene.settings.voltages) this.#draw_voltages(context, circuit, compiled, live);
		this.draw_probes(context, scene, (probe) => Circuit.probe_place(circuit, probe));
		for (const part of circuit.parts) {
			const issues = live ? live.issues.get(part.id) || [] : [];
			const box = Parts.bounds(part);
			if (damaged.has(part.id)) this.badge(context, this.at([box.right, box.top]), '×');
			else if (issues.length) this.badge(context, this.at([box.right, box.top]), '!');
		}
		if (scene.measure) this.draw_measure(context, scene.measure, (point) => this.at(point), (part) => {
			const box = Parts.bounds(part);
			return this.at([(box.left + box.right) / 2, box.bottom]);
		});
		if (scale !== null && scene.legend) this.draw_legend(context, scale, scene.free || { left: 0, bottom: 0 }, scene.legend_lift || 0);
		if (net) this.draw_net_marks(context, net.pins, net.at, net.text);
		this.#draw_wire_marks(context, preview);
		this.draw_probe_preview(context, preview);
		if (preview.marquee) this.draw_marquee(context, preview.marquee);
		if (preview.area) this.draw_area(context, preview.area);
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
		for (let index = circuit.parts.length - 1; index >= 0; index--) {
			const layout = this.#caption(circuit.parts[index]);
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
		nothing, so that its caption does not move when a simulation starts or stops.
	*/
	static caption_layout(part) {
		const definition = Parts.types[part.type];
		if (definition.marker) return null;
		const anchor = typeof definition.caption === "function" ? definition.caption(part) : definition.caption ? definition.caption.slice() : Parts.offsets(part).length === 2 ? [2, -1.45] : [0, -0.8];
		if (Parts.momentary(part)) anchor[1] = -1.75;
		const point = this.at(Parts.place(part, anchor[0], anchor[1]));
		const upright = part.rotation % 2 === 1;
		const left = definition.aside ? point.x > this.at(Parts.middle(part)).x : part.rotation === 1;
		if (upright) point.x += left ? 6 : -6;
		return this.lay_caption(part, point, upright || definition.aside ? (left ? "left" : "right") : "center", upright ? "beside" : "above", Boolean(definition.display));
	}

	// A note's box on the board in grid units, { left, top, right, bottom }: its text as the board draws it, measured.
	static note_box(note) {
		const lines = note.text.split('\n');
		let width = 0;
		for (const line of lines) width = Math.max(width, this.#text_width(line));
		return { left: note.x, top: note.y, right: note.x + width / this.grid, bottom: note.y + lines.length * Circuit.note_line };
	}


	/////////// Helpers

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

	// Context in the part's own frame: grid units, flipped (when the part is) and rotated, as Parts.place places a point.
	static #part_frame(context, part) {
		const scale = this.ratio * this.view.zoom * this.grid;
		const turns = ((part.rotation % 4) + 4) % 4;
		const cos = [1, 0, -1, 0][turns];
		const sin = [0, 1, 0, -1][turns];
		const mirror = part.flip ? -1 : 1;
		context.setTransform(scale * cos * mirror, scale * sin * mirror, -scale * sin, scale * cos, this.ratio * (this.view.x + this.view.zoom * this.grid * part.x), this.ratio * (this.view.y + this.view.zoom * this.grid * part.y));
	}

	static #draw_part(context, part, reading, color, alpha) {
		const definition = Parts.types[part.type];
		context.save();
		context.globalAlpha = alpha;
		this.#part_frame(context, part);
		context.strokeStyle = color;
		context.fillStyle = color;
		context.lineWidth = this.#stroke / this.grid;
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
			context.strokeStyle = shape.tone ? this.colors[shape.tone] : color;
			context.lineWidth = this.#stroke / this.grid * (shape.weight || 1);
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
			context.lineWidth = this.#stroke * 0.85;
			if (shape.text) {
				context.font = "600 " + (shape.size || 13) + "px " + (shape.mono ? this.fonts.mono : this.fonts.sans);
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
	}

	// Which wires are buses, kept through a drag, when nothing is compiled.
	static #note_buses(circuit, compiled) {
		if (this.#buses_of === compiled) return;
		this.#buses_of = compiled;
		this.#buses = new Set();
		for (const wire of circuit.wires) {
			const signal = compiled.signals.get(compiled.group_of.get(Circuit.key(wire.points[0][0], wire.points[0][1])));
			if (signal && signal.width > 1) this.#buses.add(wire.id);
		}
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
			context.lineWidth = this.#stroke * 0.8;
			context.stroke();
		}
	}

	// The touched net's wash, under the wires: one path, so where its wires meet the wash is no darker.
	static #draw_net_wash(context, circuit, net) {
		context.strokeStyle = this.colors.accent_wash;
		context.lineWidth = Math.max(this.#stroke * 6, this.#net_wash / this.view.zoom);
		context.lineCap = "round";
		context.lineJoin = "round";
		context.beginPath();
		for (const wire of circuit.wires) {
			if (!net.wires.has(wire.id)) continue;
			wire.points.forEach((point, index) => {
				if (index === 0) context.moveTo(point[0] * this.grid, point[1] * this.grid);
				else context.lineTo(point[0] * this.grid, point[1] * this.grid);
			});
		}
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

	// Junction dots and open ends, by the connection rules (Circuit.junctions). Zoomed out, they keep a size the eye can find.
	static #draw_junctions(context, junctions) {
		const { dots, open } = junctions;
		const radius = Math.max(this.#junction, this.#junction_screen / this.view.zoom);
		context.fillStyle = this.colors.ink_soft;
		for (const [x, y] of dots) {
			context.beginPath();
			context.arc(x * this.grid, y * this.grid, radius, 0, 2 * Math.PI);
			context.fill();
		}
		context.strokeStyle = this.colors.warn;
		context.lineWidth = this.#stroke;
		for (const [x, y] of open) {
			context.beginPath();
			context.arc(x * this.grid, y * this.grid, radius + 1, 0, 2 * Math.PI);
			context.stroke();
		}
	}

	/*
		Dots one grid square apart, moving at |I| / current_scale grid squares per second of wall-clock time, in the
		direction of conventional current. A segment whose current is not determined shows no dots. Where the device asks for
		less motion (the scene's arrows) arrowheads that stand still take their place (Arrows.js).
	*/
	static #draw_dots(context, circuit, compiled, live, { phases, arrows, settings }) {
		context.fillStyle = this.colors.ink;
		// One current's, along a path. key: its own in phases and arrows; past: how much of its way is behind it as the path begins.
		const draw_along = (path, key, current, past = 0) => {
			if (!arrows) {
				if (Math.abs(current) >= 1e-15) this.dots_along(context, path, (phases.get(key) || 0) - past, this.#dot);
				return;
			}
			const { arrow } = arrows.get(key) || { arrow: Arrows.of(current, current, settings) };
			if (arrow) this.arrows_along(context, path, arrow.way, this.#dot * arrow.size);
		};
		for (let index = 0; index < compiled.segments.length; index++) {
			const segment = compiled.segments[index];
			const flow = live.flows.get(index);
			if (flow && flow.determined) draw_along([segment.from, segment.to], 's' + index, flow.current);
		}
		// Through a part: on its two leads, with the phase carried across its body, so the flow reads as one.
		for (const part of circuit.parts) {
			const reading = live.readings.get(part.id);
			const definition = Parts.types[part.type];
			// A part of more terminals: along each lead, from its terminal into the symbol, with the current into that terminal (Parts.leads).
			if (reading && reading.terminals && definition.leads) {
				for (const lead of definition.leads(part)) {
					const path = [];
					for (const [x, y] of lead.points) path.push(Parts.place(part, x, y));
					draw_along(path, 'p' + part.id + '/' + lead.terminal, reading.terminals[lead.terminal]);
				}
				continue;
			}
			const body = definition.body;
			if (!reading || !body) continue;
			draw_along([Parts.place(part, 0, 0), Parts.place(part, body[0], 0)], 'p' + part.id, reading.current);
			draw_along([Parts.place(part, body[1], 0), Parts.place(part, 4, 0)], 'p' + part.id, reading.current, body[1]);
		}
	}

	/*
		Finds the captions that have no room among the others (see the header). The names take theirs first, in this order: that
		of the value being edited, the selected parts', the one under the pointer, the instruments' with their displays, those
		that a person gave, then the ones like R1; among equals the larger part's first. Then the values do, but those of the
		first three with their names.
	*/
	static #leave_out(parts, scene) {
		this.#left_out = new Map();
		this.#taken = [];
		if (this.view.zoom >= this.#crowded_zoom) return;
		const captions = [];
		for (const part of parts) {
			const layout = this.caption_layout(part);
			if (!layout) continue;
			const { prefix } = Parts.types[part.type];
			const numbered = part.id.startsWith(prefix) && /^\d+$/.test(part.id.slice(prefix.length));
			let turn = layout.display ? 3 : numbered ? 5 : 4;
			if (scene.editing_value && scene.editing_value.part === part.id) turn = 0;
			else if (scene.selection.has(part.id)) turn = 1;
			else if (scene.hover === part.id) turn = 2;
			const box = Parts.bounds(part);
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
			if (!this.#take_room(boxes)) this.#left_out.set(part.id, "caption");
		}
		for (const { part, layout, turn } of captions)
			if (turn > 2 && layout.value && !this.#left_out.has(part.id) && !this.#take_room([box_of(layout.value)])) this.#left_out.set(part.id, "value");
	}

	// Takes the room of boxes on the screen, { left, top, right, bottom }, unless a part of it was taken before; returns whether it did.
	static #take_room(boxes) {
		for (const box of boxes)
			for (const other of this.#taken)
				if (box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top) return false;
		this.#taken.push(...boxes);
		return true;
	}

	// A part's caption as it shows: caption_layout's without what has no room, or null where nothing of it shows.
	static #caption(part) {
		const left_out = this.#left_out.get(part.id);
		if (left_out === "caption") return null;
		const layout = this.caption_layout(part);
		if (left_out === "value") layout.value = null;
		return layout;
	}

	/*
		A part's id and value beside it (#caption). Ground, net labels and power symbols have none: their symbol
		says it all. The piece of the value under the pointer (scene.hover_value) is drawn in ink and underlined, as a
		tap edits it; the one the value editor edits is left to the editor, which covers it.
	*/
	static #draw_caption(context, part, selected, scene = null) {
		const layout = this.#caption(part);
		if (!layout) return;
		const reading = scene && scene.live ? scene.live.readings.get(part.id) || null : null;
		const display = layout.display ? Parts.display(part, reading) : null;
		if (display) this.draw_display(context, display, layout.align, layout.x, layout.display.y);
		const hover = scene && scene.hover_value && scene.hover_value.part === part.id ? scene.hover_value.key : null;
		const editing = scene && scene.editing_value && scene.editing_value.part === part.id;
		this.draw_caption_lines(context, layout, { id: selected ? this.colors.ink : this.colors.ink_soft, value: this.colors.ink_soft, hover: this.colors.ink }, editing ? null : hover);
	}

	static #draw_voltages(context, circuit, compiled, live) {
		const seen = new Set();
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
			if (net === undefined || (!bits && net < 1) || seen.has(net)) continue;
			seen.add(net);
			const point = this.to_screen({ x: wire.points[0][0] * this.grid, y: wire.points[0][1] * this.grid });
			const text = bits ? Buses.format(bits) : live.floating.has(node) ? "floats" : Units.readout(live.voltage(node), "volt", 3);
			if (this.view.zoom < this.#crowded_zoom) {
				// A voltage takes the room of the longest one, so that its neighbours do not come and go as it changes.
				const { width } = context.measureText(bits ? text : "−0.00 mV");
				if (!this.#take_room([{ left: point.x + 2, top: point.y - 17, right: point.x + width + 8, bottom: point.y - 2 }])) continue;
			}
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
