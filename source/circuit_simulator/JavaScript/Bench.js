/*
	circuit_simulator: the bench, the breadboard's view (roadmap step 5.1): its drawing and hit testing. Its camera, and the marks it
	shares with the schematic's view (captions, probes, the measure tool's, the voltage scale), are Camera.js's. The grid is the
	distance from hole to hole, 2.54 mm (Breadboard.js), so everything on it is to scale.

	What is drawn comes from the netlist and the engine's results only, as on the board: the leads and wires where Breadboard.spots
	has them, the jumpers and, as dashed lines, the connections the netlist has and the breadboard has not (Breadboard.wiring), each along its way, so that none lies on another (Tray.js, Ways.js), current dots along
	the jumpers, wires and leads at the current worked out for each (Breadboard.flows), and an LED's glow from its computed current.

	Boards (roadmap step 5.1): white plastic with black print, as the BB830's datasheet describes: rows A to J, columns numbered every five, a red
	line beside each + rail and a black one beside each − rail, broken where a board's rails are split. The parts not on any board
	lie in the tray, in rows under the boards (Tray.js). Part bodies: Bodies.js. Their colours, the boards' and the jumpers' are those of physical
	things (AGENTS.md); everything else is drawn in the interface's own.
	Ground symbols, net labels and power symbols are no things: each is a small flag with its name on the hole whose strip it names.

	With Voltages on, each strip in use is tinted in its voltage's colour (Camera.js). A touched net's strips are darker, with a ring on
	each lead in them. Mistakes (roadmap step 5.3) have a ring in the warning colour where they are; a part past a rating a !, a
	damaged one scorch marks and a ×.
	Captions: none below #caption_zoom, but for what is selected or under the pointer; the id alone below #value_zoom. A motor's display
	(roadmap step 4.9: its speed, or a stepper's angle and lost steps) is under its caption, as on the schematic.
*/
class Bench extends Camera {
	/////////////////////////// Static

	/////////// Variables

	static view = { x: 120, y: 120, zoom: 1 };
	static cased = true;

	// The colours of a board: its plastic and what is printed on it (the BB830's datasheet: white, with black print and red and black rails).
	static #plastic = { body: "#f2f0ea", edge: "#c9c6bb", groove: "#dedbd1", bevel: "#d2cfc4", hole: "#33322f", print: "#4a4b4e", red: "#c9372d", black: "#2c2d30" };
	// The colours of a box's wires, by what its lead is.
	static #wires = { plus: "red", minus: "black", other: "yellow" };
	// World units: a lead's width (0.6 mm, about 22 AWG's 0.64), a jumper's with its insulation and a box's wire's, and the current dots' radius.
	static #lead = 5.6;
	static #jumper = 13;
	static #wire = 9;
	static #dot = 2.4;
	// The zoom from which captions and their values show (see the header).
	static #caption_zoom = 0.6;
	static #value_zoom = 1.15;
	// Screen pixels: the least distance between two leads of a part for each to have a handle of its own.
	static #handle_gap = 18;
	/*
		The drawing of each type of board, made once, in holes: Map(type -> { rails, stretches }). rails: Map(the key of a rail's strip -> its box). stretches: the board from left to right, some columns at a time (#stretch),
		each { first, strips, bevels, holes }: its first column, the boxes of its columns' strips as rails has them, and two shapes for #fill_shape, { data, path, box }.
	*/
	static #drawings = new Map();
	static #stretch = 5;


	/////////// APIs

	// Shows the boards, every part, every jumper and the tray in the free area (Camera.show_box). wiring: Breadboard.wiring of the document.
	static fit(document, wiring, free) {
		const room = Object.assign({}, free);
		// Under the tray is a line of text (#draw_tray), as tall at any zoom.
		if (wiring.tray) room.bottom += 24;
		this.show_box(this.box(document, wiring), room, 1.5);
	}

	// The box around the boards, every part, every jumper and the tray with its dashed lines, { left, top, right, bottom } in holes, or null when there is none.
	static box(document, { spots, tray }) {
		const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
		const take = (other) => {
			box.left = Math.min(box.left, other.left);
			box.top = Math.min(box.top, other.top);
			box.right = Math.max(box.right, other.right);
			box.bottom = Math.max(box.bottom, other.bottom);
		};
		for (const board of document.boards) take(Breadboard.board_box(board));
		for (const part of document.parts)
			if (spots.has(part.id)) take(Breadboard.bounds(part, spots.get(part.id)));
		for (const jumper of document.jumpers)
			for (const [x, y] of [jumper.from, jumper.to]) take({ left: x, top: y, right: x, bottom: y });
		if (tray) take(tray.box);
		return box.left === Infinity ? null : box;
	}

	/*
		Draws a scene: the board's (Board.draw), but for { hover_value, junctions }, and with
		wiring: what Breadboard.wiring gives, for the document as it is drawn; the compiled bench once compiled, so with its
		components, node_of and mistakes too;
		flows: Breadboard.flows', or null;
		overloads: Breadboard.overloads', what is past a rating of the board now, or null;
		net: { group, dashed, strip, at, text } or null: the touched net's root, its name among the dashed lines, the strip touched, or null, and where its label goes, or null;
		strip: the selected strip, or null; legend: whether the voltage scale's legend shows here: beside the schematic, it has it; still:
		whether nobody can move the parts, in a picture or a page that only shows the circuit.
		preview: Builder.js's: { ghost: a part with a place, targets: [{ at, hole, taken, named }], jumper: { from, to, color }, marquee,
		cursor, between, clip }, each optional.
	*/
	static draw(scene) {
		const context = this.context;
		const { document, wiring, live, selection } = scene;
		const spots = wiring.spots;
		const preview = scene.preview || {};
		const highlight = scene.highlight || { parts: new Map(), nodes: new Map() };
		const damaged = scene.damaged || new Map();
		this.paint_background(context);
		const net = this.#net_members(scene);
		const tints = this.#strip_tints(scene);

		for (const board of document.boards) {
			this.piece(context);
			this.#draw_board(context, board, selection.has(board.id), tints, net, scene);
		}

		// The parts: what lies under each body, the body, and what goes over it.
		const states = [];
		for (const part of document.parts) {
			const spot = spots.get(part.id);
			if (!spot || Packages.of(part).mount === "flag") continue;
			const reading = live ? live.readings.get(part.id) || null : null;
			const issues = live ? live.issues.get(part.id) || [] : [];
			let color = null;
			if (scene.trail && scene.trail.parts.has(part.id)) color = this.colors.ink;
			if (highlight.parts.has(part.id)) color = this.colors[highlight.parts.get(part.id)];
			if (issues.length || damaged.has(part.id)) color = this.colors.danger;
			if (scene.hover === part.id || selection.has(part.id)) color = this.colors.ink;
			states.push({ part: part, spot: spot, body: Breadboard.body(part, spot), reading: reading, issues: issues, damaged: damaged.has(part.id), outline: color, selected: selection.has(part.id) });
		}
		for (const state of states) {
			this.piece(context);
			this.#draw_part(context, state, 1);
		}
		for (const jumper of document.jumpers) {
			this.piece(context);
			this.#draw_jumper(context, wiring.ways.get(jumper.id), jumper.color, selection.has(jumper.id) || scene.hover === jumper.id, highlight.parts.get(jumper.id), 1);
		}
		if (live && scene.settings.dots && scene.flows) {
			this.onto(context, "dots");
			this.#draw_dots(context, document, wiring, scene.flows, scene);
		}
		this.onto(context, "over");
		if (preview.ghost) {
			const spot = Breadboard.spot(preview.ghost);
			if (Packages.of(preview.ghost).mount !== "flag") this.#draw_part(context, { part: preview.ghost, spot: spot, body: Breadboard.body(preview.ghost, spot), reading: null, issues: [], damaged: false, outline: null, selected: false }, 0.7);
		}
		if (preview.jumper) this.#draw_jumper(context, [preview.jumper.from, preview.jumper.to], preview.jumper.color, false, null, 0.85);

		// The layer in pixels of the canvas: dashed lines, flags, captions and marks.
		this.use_screen(context);
		this.#draw_missing(context, wiring, net);
		if (scene.trail) this.draw_trail(context, scene.trail.lines, this.trail_width);
		for (const part of document.parts)
			if (spots.has(part.id) && Packages.of(part).mount === "flag") this.#draw_flag(context, part, spots.get(part.id), selection.has(part.id) || scene.hover === part.id, 1);
		if (preview.ghost && Packages.of(preview.ghost).mount === "flag") this.#draw_flag(context, preview.ghost, Breadboard.spot(preview.ghost), true, 0.8);
		for (const state of states) {
			this.piece(context);
			this.#draw_caption(context, document, state, scene);
		}
		this.piece(context);
		this.#draw_tray(context, document, wiring, scene.still);
		for (const mistake of (wiring.mistakes || []).concat(scene.overloads || [])) this.#draw_places(context, mistake.places);
		this.draw_probes(context, scene, (probe) => this.probe_place(document, scene.compiled, wiring, probe));
		for (const state of states) {
			if (!state.issues.length && !state.damaged) continue;
			const box = Breadboard.body_box(state.part, state.spot);
			this.badge(context, this.at([box.right, box.top]), state.damaged ? '×' : '!');
		}
		if (scene.measure) this.draw_measure(context, scene.measure, (point) => {
			const found = this.terminal_place(document, scene.compiled, wiring, point);
			return found ? this.at(found.at) : null;
		}, (part) => {
			const spot = spots.get(part.id);
			if (!spot || Packages.of(part).mount === "flag") return null;
			const box = Breadboard.body_box(part, spot);
			return this.at([(box.left + box.right) / 2, box.bottom]);
		});
		if (typeof scene.voltage_scale === "number" && live && scene.legend) this.draw_legend(context, scene.voltage_scale, scene.free, scene.legend_lift || 0);
		if (net) this.draw_net_marks(context, net.tips, scene.net.at, scene.net.text);
		this.#draw_handles(context, document, spots, selection);
		for (const target of preview.targets || []) this.#draw_target(context, document, target);
		this.draw_probe_preview(context, preview);
		if (preview.marquee) this.draw_marquee(context, preview.marquee);
		if (preview.area) this.draw_area(context, preview.area);
		if (preview.cursor) this.draw_cursor(context, preview.cursor);
	}

	// ---- where things are, in holes ----

	/*
		The way of each lead from its part's body to its tip, [[x, y]] in holes, for its drawing, its current and hit tests; null for a lead
		that is under the body. over: whether it goes over the body, as the folded lead of a part that stands on end.
	*/
	static lead_path(part, spot, lead) {
		const entry = Packages.of(part);
		const tip = spot.tips[lead];
		if (entry.mount === "flag") return null;
		if (entry.mount === "box") return this.#wire_path(part, spot, lead);
		const body = Breadboard.body(part, spot);
		if (entry.mount === "rigid") {
			// From the edge of the body straight to the pin, where the pin stands out of it.
			const [across, down] = this.#into_body(body, tip);
			if (Math.abs(down) <= body.height / 2 || Math.abs(across) > body.width / 2) return null;
			const edge = Math.sign(down) * body.height / 2;
			return [this.#out_of_body(body, across, edge), tip];
		}
		if (!body.flat) return lead === 0 ? null : [spot.tips[0], tip];
		const half = body.width / 2;
		const [across] = this.#into_body(body, tip);
		return Math.abs(across) <= half ? null : [this.#out_of_body(body, Math.sign(across) * half, 0), tip];
	}

	/*
		Where a point of the schematic is on the breadboard: { part, lead, at }, the lead of the terminal that is on it, or else of the first
		one on its net that is in a hole; or null when no part of its net is on the breadboard. compiled: the compiled circuit, or null while something is
		being dragged, when only a terminal's own point is found.
	*/
	static terminal_place(document, compiled, wiring, point) {
		for (const part of document.parts) {
			const spot = wiring.spots.get(part.id);
			if (!spot) continue;
			const terminals = Parts.terminals(part);
			for (let index = 0; index < terminals.length; index++) {
				if (terminals[index][0] !== point[0] || terminals[index][1] !== point[1]) continue;
				const lead = Packages.of(part).leads.indexOf(index);
				if (lead >= 0) return { part: part, lead: lead, at: spot.tips[lead] };
			}
		}
		// A point along a wire reads that wire's net.
		const key = compiled ? Circuit.probe_key(compiled, point[0], point[1]) : null;
		const group = key === null ? undefined : compiled.group_of.get(key);
		if (group === undefined) return null;
		for (const lead of wiring.leads)
			if (lead.hole && lead.terminal !== null && wiring.net("pin:" + lead.part.id + ':' + lead.terminal) === group) return { part: lead.part, lead: lead.lead, at: lead.at };
		return null;
	}

	// Where a probe is drawn, in Circuit.probe_place's shape, { point, reference, toward }, in holes; null when it is not on the breadboard.
	static probe_place(document, compiled, wiring, probe) {
		if (probe.kind && probe.kind !== "voltage") {
			const part = this.#part(document, probe.part);
			const spot = part ? wiring.spots.get(part.id) : null;
			if (!spot) return null;
			const body = Breadboard.body(part, spot);
			if (probe.kind !== "current") {
				const aside = Circuit.inner_place(part, probe.kind);
				if (!aside) return { point: [body.x, body.y], reference: null, toward: null };
				// On a motor's rim, which has a radius of 0.9 on the schematic, or as far out on another part.
				return { point: [body.x + aside[0] * body.width / 1.8, body.y + aside[1] * body.height / 1.8], reference: null, toward: null, aside: aside };
			}
			const lead = Packages.of(part).leads.indexOf(probe.terminal - 1);
			return lead < 0 ? null : this.clip(part, spot, lead);
		}
		const place = this.terminal_place(document, compiled, wiring, [probe.x, probe.y]);
		if (!place) return null;
		if (!probe.reference) return { point: place.at, reference: null, toward: null };
		const other = this.terminal_place(document, compiled, wiring, probe.reference);
		return other ? { point: place.at, reference: other.at, toward: null } : null;
	}

	// Where a current probe clips on a lead, and the way into the part: { point, reference, toward }.
	static clip(part, spot, lead) {
		const body = Breadboard.body(part, spot);
		const tip = spot.tips[lead];
		const path = this.lead_path(part, spot, lead);
		const from = path ? path[path.length - 2] : [body.x, body.y];
		const toward = [from[0] - tip[0], from[1] - tip[1]];
		const length = Math.hypot(toward[0], toward[1]);
		if (length === 0) return { point: tip, reference: null, toward: [0, -1] };
		// Half way along the lead, or a hole from its tip on a long wire.
		const share = Math.min(0.5, 1 / length);
		return { point: path ? [tip[0] + toward[0] * share, tip[1] + toward[1] * share] : tip, reference: null, toward: toward };
	}

	/*
		Where a part's caption goes on the canvas (Camera.lay_caption): above its body, or at its right when it is upright, and a motor's, whose wires
		leave above it; in the tray where no dashed line leaves it (Tray.js); null for a flag, whose name is all it has.
	*/
	static caption_layout(part, spot) {
		const entry = Packages.of(part);
		if (entry.mount === "flag") return null;
		const body = Breadboard.body(part, spot);
		const upright = spot.name === "beside" || Math.abs(Math.sin(body.angle)) > 0.71 || entry.kind === "motor";
		// A chip's pins stand out of its body.
		const pins = entry.kind === "dip" || entry.kind === "tactile" ? 0.4 : 0;
		const across = (Math.abs(Math.cos(body.angle)) * body.width + Math.abs(Math.sin(body.angle)) * (body.height + 2 * pins)) / 2;
		const down = (Math.abs(Math.sin(body.angle)) * body.width + Math.abs(Math.cos(body.angle)) * (body.height + 2 * pins)) / 2;
		// A box with a wire in its middle has its caption at its corner, clear of the wire.
		const corner = !upright && entry.mount === "box" && entry.leads.length % 2 === 1;
		const side = upright ? "beside" : spot.name === "below" ? "below" : "above";
		const point = this.at(upright ? [body.x + across, body.y] : [corner ? body.x - across : body.x, body.y + (side === "below" ? down : -down)]);
		if (upright) point.x += 6;
		else point.y += side === "below" ? 8 : -8;
		// A motor's display (Parts.display) is under its name, as on the schematic; a box has its own.
		return this.lay_caption(part, point, upright || corner ? "left" : "center", side, entry.kind === "motor");
	}

	// ---- hit testing (world coordinates in, but where it says pixels; document items out) ----

	/*
		The part at a world point, the last drawn first: { part, lead }, lead the one whose wire or tip is there, or null on its body.
		margin_pixels: how far beside it still counts.
	*/
	static part_at(document, spots, world, margin_pixels = 4) {
		const margin = margin_pixels / (this.view.zoom * this.grid);
		const point = [world.x / this.grid, world.y / this.grid];
		// Bodies first, then the wires and leads that go between them.
		for (const wires of [false, true]) {
			for (let index = document.parts.length - 1; index >= 0; index--) {
				const part = document.parts[index];
				const spot = spots.get(part.id);
				if (!spot || Packages.of(part).mount === "flag") continue;
				if (!wires) {
					if (this.#in_body(part, Breadboard.body(part, spot), point, margin)) return { part: part, lead: null };
					continue;
				}
				for (let lead = 0; lead < spot.tips.length; lead++) {
					const path = this.lead_path(part, spot, lead);
					for (let at = 0; path && at < path.length - 1; at++)
						if (this.#distance(point, path[at], path[at + 1]) <= margin + 0.15) return { part: part, lead: lead };
				}
			}
		}
		return null;
	}

	// The flag whose name is under a point of the canvas, in pixels, or whose hole is; or null.
	static flag_at(document, spots, point) {
		for (let index = document.parts.length - 1; index >= 0; index--) {
			const part = document.parts[index];
			if (Packages.of(part).mount !== "flag" || !spots.has(part.id)) continue;
			const box = this.#flag_box(part, spots.get(part.id));
			if (point.x >= box.left - 4 && point.x <= box.right + 4 && point.y >= box.top - 4 && point.y <= box.bottom + 4) return part;
		}
		return null;
	}

	/*
		The lead that a press at a world point takes hold of by its tip, of the parts whose ids are given (a Set), or of every part when null: { part, lead },
		the nearest within reach_pixels; or null. Only leads far enough from the part's other ones to be told apart on the screen.
	*/
	static tip_at(document, spots, world, reach_pixels, ids = null) {
		let best = null;
		for (const part of document.parts) {
			const spot = spots.get(part.id);
			if (!spot || (ids && !ids.has(part.id))) continue;
			for (const lead of this.handles(part, spot)) {
				const tip = this.to_screen({ x: spot.tips[lead][0] * this.grid, y: spot.tips[lead][1] * this.grid });
				const press = this.to_screen(world);
				const distance = Math.hypot(tip.x - press.x, tip.y - press.y);
				if (distance <= Math.min(reach_pixels, this.#nearest_tip(spot, lead) * 0.5) && (!best || distance < best.distance)) best = { part: part, lead: lead, distance: distance };
			}
		}
		return best;
	}

	// The leads of a part that can each be moved by its tip: those with a place of their own, when they are far enough apart on the screen.
	static handles(part, spot) {
		const mount = Packages.of(part).mount;
		const leads = [];
		if (mount !== "bent" && mount !== "box") return leads;
		for (let lead = 0; lead < spot.tips.length; lead++)
			if (this.#nearest_tip(spot, lead) >= this.#handle_gap) leads.push(lead);
		return leads;
	}

	/*
		The jumper at a world point: { jumper, end }, or null. end: 0 or 1 at the nearest end within reach_pixels, but not where another jumper is that is nearer; else null: the last drawn of those right there, or the nearest within half of
		reach_pixels. beside, line: the hole, [x, y], and the dashed line that are there too, or null: a jumper that is not right there has to be nearer than both.
		jumper: the document's own, as a drag changes it. That of the wiring may be from before an undo, one of a note alone, after which nothing is compiled.
	*/
	static jumper_at({ jumpers }, { ways }, world, reach_pixels, beside = null, line = null) {
		const point = [world.x / this.grid, world.y / this.grid];
		const reach = reach_pixels / (this.view.zoom * this.grid);
		let nearest = null;
		for (const jumper of jumpers) {
			const ends = [jumper.from, jumper.to];
			const length = Math.hypot(jumper.to[0] - jumper.from[0], jumper.to[1] - jumper.from[1]);
			for (let end = 0; end < 2; end++) {
				const away = Math.hypot(ends[end][0] - point[0], ends[end][1] - point[1]);
				if (away <= Math.min(reach, length / 2) && (!nearest || away < nearest.away)) nearest = { jumper: jumper, end: end, away: away };
			}
		}
		let best = null;
		let least = reach / 2;
		if (beside) least = Math.min(least, Math.hypot(point[0] - beside[0], point[1] - beside[1]));
		for (const path of line ? line.paths : []) least = Math.min(least, this.#away(point, path));
		for (let index = jumpers.length - 1; index >= 0; index--) {
			const jumper = jumpers[index];
			const away = this.#away(point, ways.get(jumper.id));
			if (away <= this.#jumper / 2 / this.grid) return nearest && (nearest.jumper === jumper || nearest.away <= away) ? nearest : { jumper: jumper, end: null };
			if (away >= least) continue;
			least = away;
			best = { jumper: jumper, end: null };
		}
		return nearest || best;
	}

	// The hole at a world point: the one whose square it is in, as Breadboard.hole_at gives it, or null.
	static hole_at(document, world) {
		return Breadboard.hole_at(document, ...this.to_grid(world));
	}

	/*
		The dashed line at a world point, the nearest within margin_pixels: one of wiring.lines, or null.
		beside: the hole or the lead's tip that is there too, [x, y] in holes, or null: a line has to be twice as near as that, and within a quarter of a hole of it there is none.
	*/
	static line_at(wiring, world, margin_pixels, beside = null) {
		const point = [world.x / this.grid, world.y / this.grid];
		let least = margin_pixels / (this.view.zoom * this.grid);
		if (beside) {
			const away = Math.hypot(point[0] - beside[0], point[1] - beside[1]);
			if (away <= 0.25) return null;
			least = Math.min(least, away / 2);
		}
		let best = null;
		for (const line of wiring.lines)
			for (const path of line.paths) {
				const away = this.#away(point, path);
				if (away > least) continue;
				least = away;
				best = line;
			}
		return best;
	}

	// The board at a world point, the last one first, or null.
	static board_at(document, world) {
		for (let index = document.boards.length - 1; index >= 0; index--) {
			const box = Breadboard.board_box(document.boards[index]);
			if (world.x >= box.left * this.grid && world.x <= box.right * this.grid && world.y >= box.top * this.grid && world.y <= box.bottom * this.grid) return document.boards[index];
		}
		return null;
	}

	// The probe drawn at a world point, either end of one between two points, the last drawn first; or null.
	static probe_at(document, compiled, wiring, world) {
		const reach = 12 / this.view.zoom;
		for (let index = document.probes.length - 1; index >= 0; index--) {
			const place = this.probe_place(document, compiled, wiring, document.probes[index]);
			if (!place) continue;
			for (const point of place.reference ? [place.point, place.reference] : [place.point])
				if (Math.hypot(point[0] * this.grid - world.x, point[1] * this.grid - world.y) <= reach) return document.probes[index];
		}
		return null;
	}

	// The potentiometer whose knob is at a world point, or null: { part, angle }, angle from its middle to the point, as Bodies.knob_turn counts it.
	static knob_at(document, spots, world) {
		for (let index = document.parts.length - 1; index >= 0; index--) {
			const part = document.parts[index];
			const spot = spots.get(part.id);
			if (!spot || Packages.of(part).kind !== "knob") continue;
			const [across, down] = this.#into_body(Breadboard.body(part, spot), [world.x / this.grid, world.y / this.grid]);
			if (Math.hypot(across, down) <= Bodies.knob_radius / Packages.pitch) return { part: part, angle: Math.atan2(across, -down) };
		}
		return null;
	}

	// The angle of a world point around the middle of a part's body, in the part's own frame.
	static angle_around(part, spot, world) {
		const [across, down] = this.#into_body(Breadboard.body(part, spot), [world.x / this.grid, world.y / this.grid]);
		return Math.atan2(across, -down);
	}

	// The caption under a point of the canvas, in pixels, the last drawn first: { part, key } as Board.caption_at gives it; or null, also where captions do not show.
	static caption_at(document, spots, point, reach = 8) {
		if (this.view.zoom < this.#value_zoom) return null;
		for (let index = document.parts.length - 1; index >= 0; index--) {
			const part = document.parts[index];
			const layout = spots.has(part.id) ? this.caption_layout(part, spots.get(part.id)) : null;
			const found = layout ? this.caption_in(layout, point, reach) : null;
			if (found) return { part: part, key: found.key };
		}
		return null;
	}


	/////////// Helpers

	static #part(document, id) {
		for (const part of document.parts)
			if (part.id === id) return part;
		return null;
	}

	// ---- geometry, in holes ----

	// A point in the frame of a body: along it and across it, from its middle.
	static #into_body(body, point) {
		const [dx, dy] = [point[0] - body.x, point[1] - body.y];
		const [cos, sin] = [Math.cos(body.angle), Math.sin(body.angle)];
		return [dx * cos + dy * sin, dy * cos - dx * sin];
	}

	static #out_of_body(body, across, down) {
		const [cos, sin] = [Math.cos(body.angle), Math.sin(body.angle)];
		return [body.x + across * cos - down * sin, body.y + across * sin + down * cos];
	}

	static #in_body(part, body, point, margin) {
		const [across, down] = this.#into_body(body, point);
		const kind = Packages.of(part).kind;
		if (!body.flat) return Math.hypot(across, down) <= body.height / 2 + margin;
		if (["can", "drum", "led", "to_18", "motor"].includes(kind) || Packages.of(part).look === "coin") return Math.hypot(across, down) <= body.width / 2 + margin;
		const [width, height] = kind === "led_adapter" ? [5 / Packages.pitch, 3.4 / Packages.pitch] : [body.width, body.height];
		return Math.abs(across) <= width / 2 + margin && Math.abs(down) <= height / 2 + margin;
	}

	static #distance(point, a, b) {
		return this.distance_to_segment({ x: point[0], y: point[1] }, { x: a[0], y: a[1] }, { x: b[0], y: b[1] });
	}

	// How far a point is from a path of points.
	static #away(point, path) {
		let least = Infinity;
		for (let at = 1; at < path.length; at++) least = Math.min(least, this.#distance(point, path[at - 1], path[at]));
		return least;
	}

	// How far, in screen pixels, a lead's tip is from the nearest other one of its part.
	static #nearest_tip(spot, lead) {
		let nearest = Infinity;
		for (let other = 0; other < spot.tips.length; other++)
			if (other !== lead) nearest = Math.min(nearest, Math.hypot(spot.tips[other][0] - spot.tips[lead][0], spot.tips[other][1] - spot.tips[lead][1]));
		return nearest * this.grid * this.view.zoom;
	}

	// A box's wire, from where it leaves the box, first straight out of it, in a curve to its tip.
	static #wire_path(part, spot, lead) {
		const root = Breadboard.roots(part, spot)[lead];
		const tip = spot.tips[lead];
		const body = Breadboard.body(part, spot);
		let out = [0, root[1] > body.y ? 1 : -1];
		if (Packages.of(part).kind === "battery") out = [root[0] > body.x ? 1 : -1, 0];
		const distance = Math.hypot(tip[0] - root[0], tip[1] - root[1]);
		const bend = [root[0] + out[0] * distance * 0.45, root[1] + out[1] * distance * 0.45];
		const path = [];
		for (let step = 0; step <= 16; step++) {
			const share = step / 16;
			const [first, middle, last] = [(1 - share) * (1 - share), 2 * share * (1 - share), share * share];
			path.push([first * root[0] + middle * bend[0] + last * tip[0], first * root[1] + middle * bend[1] + last * tip[1]]);
		}
		return path;
	}

	// ---- what is known of the strips ----

	// The touched net on the breadboard: { dashed, strips: a Set, tips: its leads' and jumpers' ends that are in holes, and its pins in the tray }, or null.
	static #net_members(scene) {
		if (!scene.net) return null;
		const { wiring } = scene;
		const strips = new Set(scene.net.strip ? [scene.net.strip] : []);
		const tips = [];
		for (const segment of wiring.segments) {
			if (wiring.net(segment.b) !== scene.net.group) continue;
			const ends = segment.lead === null ? [segment.from, segment.to] : [segment.to];
			for (let end = 0; end < segment.holes.length; end++) {
				if (!segment.holes[end]) continue;
				strips.add(segment.holes[end].strip);
				tips.push(ends[end]);
			}
		}
		for (const { net, pins } of wiring.tray ? wiring.tray.joins : [])
			for (const pin of net === scene.net.dashed ? pins : []) tips.push(pin.at);
		return { dashed: scene.net.dashed, strips: strips, tips: tips };
	}

	// With Voltages on, the colour of each strip in use: Map(strip -> colour).
	static #strip_tints(scene) {
		const tints = new Map();
		const { wiring, live, highlight } = scene;
		if (!wiring.node_of) return tints;
		for (const segment of wiring.segments) {
			for (const hole of segment.holes) {
				if (!hole || tints.has(hole.strip)) continue;
				const node = wiring.node_of.get("strip:" + hole.strip);
				if (node === undefined || node < 0) continue;
				if (highlight && highlight.nodes.has(node)) tints.set(hole.strip, this.colors[highlight.nodes.get(node)]);
				else if (live && typeof scene.voltage_scale === "number") tints.set(hole.strip, this.voltage_color(live.voltage(node), scene.voltage_scale));
			}
		}
		return tints;
	}

	// ---- boards ----

	static #draw_board(context, board, selected, tints, net, scene) {
		const type = Breadboard.type(board);
		const drawing = this.#drawing(board.type);
		const scale = this.ratio * this.view.zoom * this.grid;
		const turns = board.rotation || 0;
		const cos = [1, 0, -1, 0][turns];
		const sin = [0, 1, 0, -1][turns];
		// The board's own frame: holes, from its column 1 in its top row.
		context.setTransform(scale * cos, scale * sin, -scale * sin, scale * cos, this.ratio * (this.view.x + this.view.zoom * this.grid * board.x), this.ratio * (this.view.y + this.view.zoom * this.grid * board.y));
		const box = Breadboard.board_box({ type: board.type, x: 0, y: 0, rotation: 0 });
		const width = box.right - box.left;
		const height = box.bottom - box.top;
		context.beginPath();
		context.roundRect(box.left, box.top, width, height, 0.35);
		if (selected) {
			context.strokeStyle = this.colors.ink;
			context.lineWidth = 7 / (this.view.zoom * this.grid);
			context.stroke();
			context.strokeStyle = this.colors.page;
			context.lineWidth = 3 / (this.view.zoom * this.grid);
			context.stroke();
		}
		context.fillStyle = this.#plastic.body;
		context.fill();
		context.strokeStyle = this.#plastic.edge;
		context.lineWidth = 0.08;
		context.stroke();
		// The channel between rows E and F.
		const channel = (type.rows[4].y + type.rows[5].y) / 2;
		context.fillStyle = this.#plastic.groove;
		context.fillRect(box.left, channel - 0.5, width, 1);
		context.fillStyle = this.#plastic.bevel;
		context.fillRect(box.left, channel - 0.5, width, 0.1);

		this.#draw_strips(context, board, drawing.rails, tints, net, scene);
		this.#draw_rails(context, type);
		// Where something changes on the board, only the stretches near it are painted again (Layers.js).
		for (const stretch of drawing.stretches) {
			this.piece(context);
			this.#draw_strips(context, board, stretch.strips, tints, net, scene);
			context.fillStyle = this.#plastic.bevel;
			this.#fill_shape(context, stretch.bevels);
			context.fillStyle = this.#plastic.hole;
			this.#fill_shape(context, stretch.holes);
			this.#draw_print(context, type, box, stretch.first);
		}
		this.use_world(context);
	}

	// The lines beside the rails, − black outside and + red inside at the top, each as long as its strip, so a split rail shows its gap; and their signs at both ends.
	static #draw_rails(context, type) {
		for (const rail of type.rails) {
			const y = rail.y + (rail.sign === '-' ? -0.55 : 0.55);
			context.strokeStyle = rail.sign === '-' ? this.#plastic.black : this.#plastic.red;
			context.fillStyle = context.strokeStyle;
			context.lineWidth = 0.09;
			const [first, last] = [type.rail_groups[0][0] - 1, type.rail_groups[type.rail_groups.length - 1][1] - 1];
			const stretches = type.split === null ? [[first - 0.4, last + 0.4]] : [[first - 0.4, type.split - 1 - 0.6], [type.split - 1 + 0.6, last + 0.4]];
			context.beginPath();
			for (const [from, to] of stretches) {
				context.moveTo(from, y);
				context.lineTo(to, y);
			}
			context.stroke();
			for (const x of [first - 1, last + 1]) this.#text(context, rail.sign === '-' ? '−' : '+', x, rail.y, 0.95);
		}
	}

	// Strips, by their keys with their boxes: those in use in their voltage's colour, the touched net's and the selected one darker.
	static #draw_strips(context, board, strips, tints, net, scene) {
		for (const [key, area] of strips) {
			const strip = board.id + ':' + key;
			if (tints.has(strip)) {
				context.globalAlpha = 0.55;
				context.fillStyle = tints.get(strip);
				context.fillRect(area.left, area.top, area.right - area.left, area.bottom - area.top);
				context.globalAlpha = 1;
			}
			if ((net && net.strips.has(strip)) || scene.strip === strip) {
				context.beginPath();
				context.roundRect(area.left, area.top, area.right - area.left, area.bottom - area.top, 0.2);
				context.globalAlpha = 0.22;
				context.fillStyle = this.colors.well;
				context.fill();
				context.globalAlpha = 1;
				context.strokeStyle = this.colors.well;
				context.lineWidth = 0.09;
				context.stroke();
			}
		}
	}

	// What is printed on a stretch of a board, by its first column: the numbers of every fifth column and of the first, and at the board's ends the letters of its rows. Where it would be too small to read, nothing.
	static #draw_print(context, type, box, first) {
		if (this.view.zoom * this.grid * 0.6 < 5) return;
		context.fillStyle = this.#plastic.print;
		const last = Math.min(type.columns, first + this.#stretch - 1);
		for (const row of type.rows) {
			if (first === 1) this.#text(context, row.letter.toUpperCase(), (box.left - 0.35) / 2, row.y, 0.62);
			if (last === type.columns) this.#text(context, row.letter.toUpperCase(), (box.right + type.columns - 1 + 0.35) / 2, row.y, 0.62);
		}
		const [top, bottom] = [type.rows[0].y - 0.85, type.rows[type.rows.length - 1].y + 0.85];
		for (let column = first; column <= last; column++) {
			if (column !== 1 && column % 5) continue;
			this.#text(context, String(column), column - 1, top, 0.56);
			this.#text(context, String(column), column - 1, bottom, 0.56);
		}
	}

	// A word printed on a board, its middle at x, y, of a height in holes.
	static #text(context, text, x, y, height) {
		context.save();
		context.translate(x, y);
		context.scale(0.02, 0.02);
		context.font = "600 " + height * 50 + "px " + this.fonts.sans;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillText(text, 0, 0);
		context.restore();
	}

	// A type's holes and strips, for drawing them (#drawings).
	static #drawing(key) {
		if (this.#drawings.has(key)) return this.#drawings.get(key);
		const drawing = { rails: new Map(), stretches: [] };
		const nowhere = () => ({ left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
		const reach = (box, { x, y }, half) => {
			box.left = Math.min(box.left, x - half);
			box.top = Math.min(box.top, y - half);
			box.right = Math.max(box.right, x + half);
			box.bottom = Math.max(box.bottom, y + half);
		};
		const square = ({ x, y }, half) => `M${(x - half).toFixed(2)} ${(y - half).toFixed(2)}h${2 * half}v${2 * half}h${-2 * half}z`;
		for (let first = 1; first <= Breadboard.types[key].columns; first += this.#stretch) {
			const box = nowhere();
			drawing.stretches.push({ first: first, strips: new Map(), bevels: { data: '', path: null, box: box }, holes: { data: '', path: null, box: box } });
		}
		for (const hole of Breadboard.holes(key)) {
			const { strips, bevels, holes } = drawing.stretches[Math.floor((hole.column - 1) / this.#stretch)];
			bevels.data += square(hole, 0.25);
			holes.data += square(hole, 0.16);
			reach(bevels.box, hole, 0.25);
			// A row has a letter, and a rail a name.
			const list = hole.row.length === 1 ? strips : drawing.rails;
			if (!list.has(hole.strip)) list.set(hole.strip, nowhere());
			reach(list.get(hole.strip), hole, 0.42);
		}
		this.#drawings.set(key, drawing);
		return drawing;
	}

	// Fills a shape that comes often, { data: its path as SVG writes it, path: the same for a canvas, made when it is first drawn, box: one that it is in }.
	static #fill_shape(context, shape) {
		if (context instanceof SvgCanvas) {
			context.fill_shape(shape.data);
			return;
		}
		if (!shape.path) shape.path = new Path2D(shape.data);
		if (context instanceof Layers) context.fill_shape(shape);
		else context.fill(shape.path);
	}

	// ---- parts and wires ----

	// One part: its leads, its body, and its wires or folded lead over it. state: see draw.
	static #draw_part(context, state, alpha) {
		const { part, spot, body } = state;
		const entry = Packages.of(part);
		this.use_world(context);
		context.globalAlpha = alpha;
		if (entry.mount === "bent" && body.flat) {
			for (let lead = 0; lead < spot.tips.length; lead++) {
				const path = this.lead_path(part, spot, lead);
				if (path) this.#draw_metal(context, path);
			}
		}
		// The body's own frame: millimetres, from its middle.
		const scale = this.ratio * this.view.zoom * this.grid / Packages.pitch;
		const [cos, sin] = [Math.cos(body.angle), Math.sin(body.angle)];
		context.setTransform(scale * cos, scale * sin, -scale * sin, scale * cos, this.ratio * (this.view.x + this.view.zoom * this.grid * body.x), this.ratio * (this.view.y + this.view.zoom * this.grid * body.y));
		Bodies.draw(context, part, { flat: body.flat, reading: state.reading, damaged: state.damaged, detail: this.view.zoom * this.grid / Packages.pitch });
		if (state.outline) {
			const pixel = Packages.pitch / (this.view.zoom * this.grid);
			Bodies.outline(context, part, body.flat, 2 * pixel);
			context.strokeStyle = this.colors.well;
			context.lineWidth = (state.selected ? 5 : 4) * pixel;
			context.stroke();
			context.strokeStyle = state.outline;
			context.lineWidth = (state.selected ? 2 : 1.4) * pixel;
			context.stroke();
		}
		this.use_world(context);
		if (entry.mount === "bent" && !body.flat) this.#draw_metal(context, this.lead_path(part, spot, 1));
		if (entry.mount === "box") {
			for (let lead = 0; lead < spot.tips.length; lead++) {
				const name = Packages.lead_name(part, lead);
				const color = name.includes('+') || name.startsWith("incoming") || name.startsWith("input") ? this.#wires.plus : name.includes('−') || name.startsWith("COM") || name.startsWith("outgoing") ? this.#wires.minus : this.#wires.other;
				this.#draw_wire(context, this.lead_path(part, spot, lead), this.#wire, color, null);
			}
		}
		else {
			// Where a lead goes into its hole under the body.
			for (let lead = 0; lead < spot.tips.length; lead++) {
				if (this.lead_path(part, spot, lead) || entry.kind === "dip" || entry.kind === "tactile") continue;
				context.beginPath();
				context.arc(spot.tips[lead][0] * this.grid, spot.tips[lead][1] * this.grid, 3, 0, 2 * Math.PI);
				context.fillStyle = "rgba(255, 255, 255, 0.5)";
				context.fill();
				context.strokeStyle = "rgba(0, 0, 0, 0.45)";
				context.lineWidth = 1;
				context.stroke();
			}
		}
		context.globalAlpha = 1;
	}

	// A bare lead along a path, its tip in the hole.
	static #draw_metal(context, path) {
		context.lineCap = "round";
		this.#trace(context, path);
		context.strokeStyle = "rgba(0, 0, 0, 0.5)";
		context.lineWidth = this.#lead + 1.6;
		context.stroke();
		context.strokeStyle = "#b9bdc2";
		context.lineWidth = this.#lead;
		context.stroke();
	}

	// An insulated wire along a path, bare at its tip; mark, the colour of an outline around it, or null.
	static #draw_wire(context, path, width, name, mark) {
		const { fill, edge } = Bodies.wire_color(name);
		context.lineJoin = "round";
		context.lineCap = "round";
		this.#trace(context, path);
		if (mark) {
			const pixel = 1 / this.view.zoom;
			context.strokeStyle = this.colors.well;
			context.lineWidth = width + 9 * pixel;
			context.stroke();
			context.strokeStyle = mark;
			context.lineWidth = width + 6 * pixel;
			context.stroke();
		}
		context.strokeStyle = edge;
		context.lineWidth = width + 1.8;
		context.stroke();
		context.strokeStyle = fill;
		context.lineWidth = width;
		context.stroke();
		context.strokeStyle = "rgba(255, 255, 255, 0.22)";
		context.lineWidth = width * 0.25;
		context.stroke();
		const tip = path[path.length - 1];
		context.beginPath();
		context.arc(tip[0] * this.grid, tip[1] * this.grid, this.#lead / 2, 0, 2 * Math.PI);
		context.fillStyle = "#dfe2e5";
		context.fill();
		context.strokeStyle = "rgba(0, 0, 0, 0.5)";
		context.lineWidth = 0.9;
		context.stroke();
	}

	// A jumper along its way (Breadboard.wiring's ways).
	static #draw_jumper(context, way, color, marked, highlight, alpha) {
		this.use_world(context);
		context.globalAlpha = alpha;
		this.#draw_wire(context, way, this.#jumper, color, marked ? this.colors.ink : highlight ? this.colors[highlight] : null);
		// The bare metal at its first end too.
		context.beginPath();
		context.arc(way[0][0] * this.grid, way[0][1] * this.grid, this.#lead / 2, 0, 2 * Math.PI);
		context.fillStyle = "#dfe2e5";
		context.fill();
		context.strokeStyle = "rgba(0, 0, 0, 0.5)";
		context.lineWidth = 0.9;
		context.stroke();
		context.globalAlpha = 1;
	}

	static #trace(context, path) {
		context.beginPath();
		context.moveTo(path[0][0] * this.grid, path[0][1] * this.grid);
		for (let index = 1; index < path.length; index++) context.lineTo(path[index][0] * this.grid, path[index][1] * this.grid);
	}

	/*
		Dots along every jumper, wire and lead that shows, one hole apart, moving as on the board, or arrowheads that stand still, as
		there. A current that is not determined, as in two jumpers side by side, shows none.
	*/
	static #draw_dots(context, document, wiring, flows, { phases, arrows, settings }) {
		this.use_world(context);
		const parts = new Map();
		for (const part of document.parts) parts.set(part.id, part);
		const flowing = [];
		for (let index = 0; index < wiring.segments.length; index++) {
			const segment = wiring.segments[index];
			const flow = flows.get(index);
			if (!flow || !flow.determined) continue;
			const { arrow } = arrows ? arrows.get('b' + index) || { arrow: Arrows.of(flow.current, flow.current, settings) } : { arrow: null };
			if (arrows ? !arrow : Math.abs(flow.current) < 1e-15) continue;
			let path = segment.lead === null ? wiring.ways.get(segment.id) : null;
			if (segment.lead !== null) path = this.lead_path(parts.get(segment.id), wiring.spots.get(segment.id), segment.lead);
			if (path) flowing.push({ path: path, arrow: arrow, phase: phases.get('b' + index) || 0 });
		}
		context.save();
		for (const [color, edge] of [["rgba(0, 0, 0, 0.6)", 1], [this.colors.ink, 0]]) {
			context.fillStyle = color;
			this.dotted(context, color, this.#dot + edge);
			for (const { path, arrow, phase } of flowing)
				if (arrow) this.arrows_along(context, path, arrow.way, this.#dot * arrow.size + edge);
				else this.dots_along(context, path, phase);
		}
		context.restore();
	}

	// ---- marks, in pixels of the canvas ----

	/*
		The dashed lines: the connections the netlist has and the breadboard has not (wiring.lines), with a dot where one branches or ends in a hole, and its net's name where it has room; the touched net's stronger, over the others.
		Zoomed out they are thinner, as they are nearer to each other then.
	*/
	static #draw_missing(context, wiring, net) {
		const thin = Math.max(0.6, Math.min(1, this.view.zoom * 2));
		const edge = 1.25 * thin;
		const draw_dots = (dots, radius, color) => {
			context.fillStyle = color;
			for (const dot of dots) {
				const point = this.at(dot);
				context.beginPath();
				context.arc(point.x, point.y, radius, 0, 2 * Math.PI);
				context.fill();
			}
		};
		for (const over of net ? [false, true] : [false])
			for (const { net: own, paths, dots } of wiring.lines) {
				const touched = net !== null && net.dashed === own;
				if (touched !== over) continue;
				context.globalAlpha = net && !touched ? 0.45 : 0.95;
				// A dot is smaller than a hole. Its dark edge, as a line has one, is under the line.
				const radius = (touched ? 3.5 : 3) * Math.min(1, this.view.zoom * 1.3);
				draw_dots(dots, radius + edge, this.colors.well);
				for (const path of paths) {
					const points = [];
					for (const point of path) points.push(this.at(point));
					this.dashed_path(context, points, this.colors.ink, (touched ? 2 : 1.4) * thin, edge);
				}
				draw_dots(dots, radius, this.colors.ink);
				context.globalAlpha = 1;
			}
		if (this.view.zoom < this.#caption_zoom) return;
		context.font = "600 10.5px " + this.fonts.mono;
		context.textAlign = "left";
		context.textBaseline = "bottom";
		for (const { net: own, name, rooms } of wiring.lines) {
			if (!name) continue;
			const width = context.measureText(name).width;
			// Once at each height, in the first room from the left that is wide enough.
			let last = null;
			for (const [from, to, y] of rooms) {
				if (y === last || (to - from) * this.grid * this.view.zoom < width + 24) continue;
				last = y;
				const point = this.at([from, y]);
				this.pill(context, name, point.x + 12, point.y + 5.5, net && net.dashed !== own ? this.colors.ink_faint : this.colors.ink_soft);
			}
		}
	}

	// A flag's text: what its symbol names.
	static #flag_text(part) {
		return part.type === "ground" ? "Ground" : Parts.net_name(part) || part.id;
	}

	// Where a flag's text lies on the canvas, in pixels: { left, top, right, bottom }.
	static #flag_box(part, spot) {
		const point = this.at(spot.tips[0]);
		const context = this.context;
		context.save();
		context.font = "600 11px " + this.fonts.mono;
		const width = context.measureText(this.#flag_text(part)).width;
		context.restore();
		return { left: point.x + 8, top: point.y - 28, right: point.x + 8 + width + 12, bottom: point.y - 10 };
	}

	static #draw_flag(context, part, spot, marked, alpha) {
		const box = this.#flag_box(part, spot);
		const point = this.at(spot.tips[0]);
		context.globalAlpha = alpha;
		context.beginPath();
		context.moveTo(point.x, point.y);
		context.lineTo(box.left + 5, box.bottom);
		this.stroke(context, this.colors.ink, 1.5);
		context.beginPath();
		context.arc(point.x, point.y, 4, 0, 2 * Math.PI);
		this.stroke(context, this.colors.ink, 1.5);
		context.beginPath();
		context.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, 3);
		context.fillStyle = this.colors.well;
		context.fill();
		context.strokeStyle = marked ? this.colors.ink : this.colors.line_strong;
		context.lineWidth = marked ? 1.5 : 1;
		context.stroke();
		context.font = "600 11px " + this.fonts.mono;
		context.textAlign = "left";
		context.textBaseline = "middle";
		context.fillStyle = this.colors.ink;
		context.fillText(this.#flag_text(part), box.left + 6, (box.top + box.bottom) / 2 + 0.5);
		context.globalAlpha = 1;
	}

	// A part's id and value beside it (see the header): dark on a board, in the interface's ink beside one.
	static #draw_caption(context, document, state, scene) {
		const shown = state.selected || scene.hover === state.part.id;
		if (this.view.zoom < this.#caption_zoom && !shown) return;
		const layout = this.caption_layout(state.part, state.spot);
		if (this.view.zoom < this.#value_zoom && !shown) layout.value = null;
		const on_board = this.board_at(document, this.to_world({ x: layout.x + (layout.align === "left" ? 8 : 0), y: layout.id.y })) !== null;
		// Behind it a patch: on a board of its own white, over the holes, and in the tray of the ground's colour, over the dashed lines.
		const ground = on_board ? this.#plastic.body : state.spot.placed ? null : this.colors.well;
		const hover = scene.hover_value && scene.hover_value.part === state.part.id ? scene.hover_value.key : null;
		const editing = scene.editing_value && scene.editing_value.part === state.part.id;
		if (ground) {
			const left = Math.min(layout.id.left, layout.value ? layout.value.left : Infinity);
			const right = Math.max(layout.id.right, layout.value ? layout.value.right : -Infinity);
			const bottom = layout.value ? layout.value.y : layout.id.y;
			context.beginPath();
			context.roundRect(left - 3, layout.id.y - 7, right - left + 6, bottom - layout.id.y + 14, 3);
			context.globalAlpha = 0.88;
			context.fillStyle = ground;
			context.fill();
			context.globalAlpha = 1;
		}
		const dark = { id: this.colors.page, value: "#3d4046", hover: this.colors.page };
		const light = { id: shown ? this.colors.ink : this.colors.ink_soft, value: this.colors.ink_soft, hover: this.colors.ink };
		this.draw_caption_lines(context, layout, on_board ? dark : light, editing ? null : hover);
		const display = layout.display ? Parts.display(state.part, state.reading) : null;
		if (display) this.draw_display(context, display, layout.align, layout.x, layout.display.y);
	}

	// A line under the tray that says what lies there, and what to do with it where one can (still: see draw).
	static #draw_tray(context, document, wiring, still) {
		if (!wiring.tray) return;
		const point = this.at([wiring.tray.box.left, wiring.tray.box.bottom]);
		context.font = "12px " + this.fonts.sans;
		context.textAlign = "left";
		context.textBaseline = "top";
		context.fillStyle = this.colors.ink_soft;
		context.fillText(!document.boards.length ? "These parts wait for a breadboard" : still ? "Not on the breadboard yet" : "Not on the breadboard yet: drag each one into its holes", point.x, point.y + 10);
	}

	// Rings in the warning colour on the places of a mistake.
	static #draw_places(context, places) {
		for (const place of places) {
			const point = this.at(place);
			context.beginPath();
			context.arc(point.x, point.y, 8, 0, 2 * Math.PI);
			this.stroke(context, this.colors.warn, 2);
		}
	}

	// The handles of the one part or jumper selected: a dot on each lead's tip and each end that can be moved by itself.
	static #draw_handles(context, document, spots, selection) {
		if (selection.size !== 1) return;
		const [id] = selection;
		const points = [];
		const part = this.#part(document, id);
		if (part && spots.has(id))
			for (const lead of this.handles(part, spots.get(id))) points.push(spots.get(id).tips[lead]);
		for (const jumper of document.jumpers)
			if (jumper.id === id) points.push(jumper.from, jumper.to);
		for (const place of points) {
			const point = this.at(place);
			context.beginPath();
			context.arc(point.x, point.y, 5, 0, 2 * Math.PI);
			context.fillStyle = this.colors.ink;
			context.fill();
			context.strokeStyle = this.colors.well;
			context.lineWidth = 2;
			context.stroke();
		}
	}

	// Where a lead or an end that is being moved would go: a ring on the hole, in the warning colour when something is in it, with its name when it is named; a cross in no hole.
	static #draw_target(context, document, target) {
		const point = this.at(target.at);
		context.beginPath();
		if (target.hole) {
			context.arc(point.x, point.y, Math.max(8, 0.5 * this.grid * this.view.zoom), 0, 2 * Math.PI);
			this.stroke(context, target.taken ? this.colors.warn : this.colors.ink, 2);
		}
		else {
			context.moveTo(point.x - 6, point.y - 6);
			context.lineTo(point.x + 6, point.y + 6);
			context.moveTo(point.x + 6, point.y - 6);
			context.lineTo(point.x - 6, point.y + 6);
			this.stroke(context, this.colors.warn, 2);
		}
		if (!target.named) return;
		context.font = "600 12px " + this.fonts.mono;
		context.textAlign = "left";
		context.textBaseline = "bottom";
		const text = target.hole ? Breadboard.hole_label(document, target.hole) + (target.taken ? ", in use" : '') : "no hole here";
		this.pill(context, text, point.x + Math.max(14, 0.6 * this.grid * this.view.zoom), point.y - 10, target.hole && !target.taken ? this.colors.ink : this.colors.warn);
	}
}
