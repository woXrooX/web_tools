/*
	circuit_simulator: the circuit document, its file format, the examples, and how a document becomes a netlist.

	File format, version 2. A saved .json and every circuit kept in the browser (Store.js) hold the same document, read
	by the same loader (read), and so does the clipboard (Clipboard.js), with only parts, wires and probes. Units are SI
	and positions are grid units. A missing field takes its default.
	format: "circuit_simulator". A file without it is not opened.
	version: the version of this format the file was written in (see "Versions"). Default 1.
	name: text, optional. Save writes it; Open names the new circuit after it, or after the file when it is missing.
	parts: a list of { id, type, x, y, rotation, flip, values }.
	part type: a key of Parts.types.
	part id: text, unique. Default: the type's prefix and the next free number, as R3.
	part x and y: integers, the grid point that the part's terminal offsets (Parts.types) start from. Default 0.
	part rotation: quarter turns clockwise on the screen, 0 to 3. Default 0.
	part flip: true when the part is mirrored left to right in its own frame, before its rotation (Parts.place); left
	out when it is not. Default false. Since version 2.
	part values: one number per field of the type (Parts.types[type].values), in that field's SI unit and range. A field that is missing, unreadable or out of its range takes its default (initial). A switch also has closed, true or false, default false. A push button's state is not saved: it starts released.
	wires: a list of { id, points }. id: text, unique; default W and the next free number. points: two or more [x, y] integers, joined by straight segments. Repeated points, and points in the middle of a straight run, are dropped.
	probes: a list of { id, x, y }, grid points whose voltage the scope draws. id: text, unique; default P and the next free number.
	settings: { rate, dots, voltages, current_scale, options }.
	settings rate: circuit seconds per wall-clock second, above 0. Default 1e-3.
	settings dots: current dots on the wires, true or false. Default true.
	settings voltages: every node's voltage on the board, true or false. Default false.
	settings current_scale: amperes, above 0. Dots move |I| / current_scale grid squares per wall-clock second. Default 5e-3.
	settings options: only the engine tolerances that differ from Engine.defaults, each above 0: reltol (no unit), vntol (V), abstol (A), chgtol (C), gmin (S), trtol (no unit). Defaults are not stored, so a change of default reaches old circuits.
	view: { x, y, zoom }, or null to fit the circuit to the screen. x and y: CSS pixels, where the world's origin is on the screen. zoom: screen pixels per world unit, above 0 (a grid square is Background.grid world units). Default null.

	Versions: bump version only when an older reader would misread a newer file. An optional field with a default is
	not a reason. Each bump adds the migration from the version before (#migrations[n] turns version n into n + 1), so
	every older file opens. A file from a newer version opens with what this version understands, and read says so.
	read never fixes anything silently: each kind of repair it makes adds a note, which the app shows.
	Version 2 (roadmap step 2.3) adds part flip. A version 1 reader would draw a flipped part unflipped, with its
	terminals elsewhere, and so read another circuit; with version 2 it says the file is newer. A version 1 file has no
	flipped part, so its migration changes nothing.

	Connections (connections, used by compile and by the editor): a wire is one conductor, so all its points are one
	node. A part terminal or a wire's vertex (an end or a corner) that lies anywhere on a wire joins it, so a wire's end
	on another wire's middle is a T junction; two wires that only cross do not join. Terminals on the same grid point
	join. Wires are kept simplified (simplify, on reading and after every edit), so a vertex is always an end, a corner
	or the tip of a wire that doubles back, never a hidden point in a straight run: a crossing never connects. Where
	three or more connections meet, the board draws a junction dot (junctions); a crossing has none.
	Every node touched by a ground symbol is node 0. A part with a terminal that touches nothing else carries no current
	(Kirchhoff's current law at that open end), so it is left out of the netlist and reported, not simulated.

	Wire currents (flows): inside a node, the wires form a graph. The current a part terminal draws or gives enters it at
	that point. On a wire segment that is a bridge of this graph, the current is fixed by Kirchhoff's current law alone.
	Around a loop of ideal wires the split is not determined (it would depend on the wires' tiny resistances), so those
	segments are marked undetermined and show no current dots.
*/
class Circuit {
	/////////////////////////// Static

	/////////// Variables

	static format = "circuit_simulator";
	static version = 2;

	static settings_defaults = { rate: 1e-3, dots: true, voltages: false, current_scale: 5e-3 };

	// Example circuits. Each opens as a new circuit, so an example itself never changes. Tests/run.js opens and simulates every one.
	static examples = [
		{ id: "led", name: "LED and switch", about: "A 5 V source, a switch, 150 Ω and a red LED: about 20 mA when the switch is closed.", build: () => Circuit.#led_example() },
		{ id: "junctions", name: "Junctions and crossings", about: "A 5 V rail feeds two branches of 150 Ω and a red LED, about 20.4 mA each. The first leaves the middle of the rail at a T junction, marked with a dot; the second turns down from the rail's end, a corner without one. The wire of a 3.3 V circuit crosses both branches with no dot: crossings never connect, so its LED carries about 20.0 mA from its own source alone. Touch a wire to see its whole net.", build: () => Circuit.#junctions_example() },
		{ id: "rc_line", name: "RC line, 500 sections", about: "A 5 V square wave into 500 sections of 1 kΩ and 4 pF, like a long wire with resistance and capacitance in 500 lumped steps: each section delays and rounds the edges more. The scope shows the input and the line a quarter, half and three quarters along, and at its end. 502 unknowns, solved by the sparse LU with no fill-in.", build: () => Circuit.#rc_line_example() }
	];

	// #migrations[n] turns a document of version n into version n + 1 (see "Versions").
	static #migrations = {
		// Version 2 adds part flip, and a version 1 file has no flipped part: nothing changes.
		1: (data) => data
	};

	// The engine options a document may store (see the format above).
	static #option_keys = ["reltol", "vntol", "abstol", "chgtol", "gmin", "trtol"];


	/////////// APIs

	static empty() {
		return { format: this.format, version: this.version, parts: [], wires: [], probes: [], settings: Object.assign({ options: {} }, this.settings_defaults), view: null };
	}

	// A new document of an example, by its id in examples. Without an id, the first example: the LED board.
	static example(id = this.examples[0].id) {
		const entry = this.examples.find((item) => item.id === id);
		if (!entry) throw new Error("No example named " + id + '.');
		return entry.build();
	}

	/*
		A document from anywhere (the browser's store, a file), migrated to this version and repaired.
		Returns { document, name, notes }: name is the file's name field or null; notes says, in plain words, what was
		repaired or left out (empty when nothing was). Unknown part types and broken wires are left out; a value outside
		its range or unreadable takes its default. Never throws.
	*/
	static read(data) {
		const notes = [];
		const document = this.empty();
		if (!data || typeof data !== "object" || Array.isArray(data)) {
			notes.push("It holds no circuit, so it opened empty.");
			return { document: document, name: null, notes: notes };
		}
		const name = typeof data.name === "string" && data.name.trim() ? data.name.trim() : null;
		let version = data.version === undefined ? 1 : data.version;
		if (!Number.isInteger(version) || version < 1) {
			notes.push("Its format version, " + String(data.version) + ", is not one this tool writes, so it was read as version 1.");
			version = 1;
		}
		if (version > this.version) notes.push("It was saved by a newer version of this tool (format version " + version + "). Anything this version does not understand was left out.");
		let source = data;
		for (let step = version; step < this.version; step++) source = this.#migrations[step](source);

		const unknown_types = new Set();
		const rounded = new Set();
		const unreadable = new Set();
		const renamed = [];
		const reset = [];
		// A grid coordinate: kept when whole, rounded (and noted) when not, 0 (and noted) when unreadable, 0 when missing.
		const integer = (value, owner) => {
			if (Number.isInteger(value)) return value;
			if (value === undefined) return 0;
			if (Number.isFinite(value)) {
				rounded.add(owner);
				return Math.round(value);
			}
			unreadable.add(owner);
			return 0;
		};
		const keep_id = (item, items, fallback) => {
			const id = item.id;
			if (typeof id === "string" && id && !items.some((other) => other.id === id)) return id;
			if (id !== undefined) renamed.push(String(id) + " became " + fallback);
			return fallback;
		};

		for (const item of Array.isArray(source.parts) ? source.parts : []) {
			if (!item || typeof item !== "object") continue;
			if (!Parts.types[item.type]) {
				unknown_types.add(String(item.type));
				continue;
			}
			const definition = Parts.types[item.type];
			const label = typeof item.id === "string" && item.id ? item.id : item.type;
			const part = Parts.create(item.type, integer(item.x, label), integer(item.y, label), document.parts);
			part.id = keep_id(item, document.parts, part.id);
			part.rotation = ((integer(item.rotation, label) % 4) + 4) % 4;
			if (item.flip === true) part.flip = true;
			else if (item.flip !== undefined && item.flip !== false) reset.push(part.id + " flip");
			const values = item.values && typeof item.values === "object" ? item.values : {};
			for (const field of definition.values) {
				const value = values[field.key];
				if (Number.isFinite(value) && value >= field.min && value <= field.max) part.values[field.key] = value;
				else if (value !== undefined) reset.push(part.id + ' ' + field.label.toLowerCase());
			}
			if (definition.state && !definition.state.momentary && typeof values[definition.state.key] === "boolean") part.values[definition.state.key] = values[definition.state.key];
			if (definition.valid && definition.valid(part.values)) {
				reset.push(part.id + ": " + definition.valid(part.values));
				for (const field of definition.values) part.values[field.key] = field.initial;
			}
			document.parts.push(part);
		}

		let broken_wires = 0;
		for (const item of Array.isArray(source.wires) ? source.wires : []) {
			if (!item || typeof item !== "object" || !Array.isArray(item.points)) {
				broken_wires++;
				continue;
			}
			const label = typeof item.id === "string" && item.id ? item.id : "a wire";
			const points = this.simplify(item.points.filter((point) => Array.isArray(point) && point.length === 2).map((point) => [integer(point[0], label), integer(point[1], label)]));
			if (points.length < 2) {
				broken_wires++;
				continue;
			}
			document.wires.push({ id: keep_id(item, document.wires, this.#free_id('W', document.wires)), points: points });
		}

		for (const item of Array.isArray(source.probes) ? source.probes : []) {
			if (!item || typeof item !== "object") continue;
			const label = typeof item.id === "string" && item.id ? item.id : "a probe";
			document.probes.push({ id: keep_id(item, document.probes, this.#free_id('P', document.probes)), x: integer(item.x, label), y: integer(item.y, label) });
		}

		const settings = source.settings && typeof source.settings === "object" ? source.settings : {};
		const ignored = [];
		const setting = (key, accept) => {
			if (settings[key] === undefined) return;
			if (accept(settings[key])) document.settings[key] = settings[key];
			else ignored.push(key);
		};
		setting("rate", (value) => Number.isFinite(value) && value > 0);
		setting("dots", (value) => typeof value === "boolean");
		setting("voltages", (value) => typeof value === "boolean");
		setting("current_scale", (value) => Number.isFinite(value) && value > 0);
		const options = settings.options && typeof settings.options === "object" ? settings.options : {};
		for (const key of this.#option_keys) {
			if (options[key] === undefined) continue;
			if (Number.isFinite(options[key]) && options[key] > 0) document.settings.options[key] = options[key];
			else ignored.push(key);
		}
		const view = source.view;
		if (view && Number.isFinite(view.x) && Number.isFinite(view.y) && Number.isFinite(view.zoom) && view.zoom > 0) document.view = { x: view.x, y: view.y, zoom: view.zoom };

		if (unknown_types.size) notes.push("Parts of types this version does not know were left out: " + Array.from(unknown_types).join(", ") + '.');
		if (broken_wires) notes.push(broken_wires + (broken_wires === 1 ? " wire had" : " wires had") + " fewer than two points and " + (broken_wires === 1 ? "was" : "were") + " left out.");
		if (reset.length) notes.push("These values were out of range, unreadable or did not fit together, so they took their defaults: " + reset.join("; ") + '.');
		if (rounded.size) notes.push("These were not on whole grid points and were moved to the nearest: " + Array.from(rounded).join(", ") + '.');
		if (unreadable.size) notes.push("These had unreadable positions and were placed at 0: " + Array.from(unreadable).join(", ") + '.');
		if (renamed.length) notes.push("These names were repeated or not text, so they were renamed: " + renamed.join(", ") + '.');
		if (ignored.length) notes.push("These settings were unreadable and kept their defaults: " + ignored.join(", ") + '.');
		return { document: document, name: name, notes: notes };
	}

	static key(x, y) {
		return x + ',' + y;
	}

	static next_wire_id(document) {
		return this.#free_id('W', document.wires);
	}

	static next_probe_id(document) {
		return this.#free_id('P', document.probes);
	}

	// Points without repeats or points in the middle of a straight run.
	static simplify(points) {
		const kept = [];
		for (const point of points) {
			const last = kept[kept.length - 1];
			if (last && last[0] === point[0] && last[1] === point[1]) continue;
			kept.push([point[0], point[1]]);
		}
		for (let index = kept.length - 2; index > 0; index--) {
			const [a, b, c] = [kept[index - 1], kept[index], kept[index + 1]];
			if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0) kept.splice(index, 1);
		}
		return kept;
	}

	// True when grid point p lies on the segment from a to b, ends included.
	static on_segment(p, a, b) {
		const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
		if (cross !== 0) return false;
		return p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
	}

	/*
		The connections of a document (see "Connections" above): every registered point (each part terminal and each
		wire vertex), joined by the rules; each wire's segments, split at every registered point on them; and the part
		terminals. find(key) gives a point's group, one for each set of connected conductors, also for wires that touch
		no part. compile builds the netlist on it, and the editor checks with it that an edit loses no connection.
		{ find, points: Map(key -> [x, y]), segments: [{ wire, a, b, from, to }], terminals: [{ part, index, key }] }
	*/
	static connections(document) {
		const parent = new Map();
		const find = (key) => {
			let root = key;
			while (parent.get(root) !== root) root = parent.get(root);
			while (parent.get(key) !== root) {
				const next = parent.get(key);
				parent.set(key, root);
				key = next;
			}
			return root;
		};
		const join = (a, b) => {
			const root_a = find(a);
			const root_b = find(b);
			if (root_a !== root_b) parent.set(root_a, root_b);
		};
		const points = new Map();
		const add = (x, y) => {
			const key = this.key(x, y);
			if (!parent.has(key)) {
				parent.set(key, key);
				points.set(key, [x, y]);
			}
			return key;
		};

		const terminals = [];
		for (const part of document.parts) {
			Parts.terminals(part).forEach(([x, y], index) => terminals.push({ part: part, index: index, key: add(x, y) }));
		}
		for (const wire of document.wires) {
			const first = add(wire.points[0][0], wire.points[0][1]);
			for (const point of wire.points) join(first, add(point[0], point[1]));
		}
		/*
			Junctions: a registered point anywhere on a wire joins it, and splits the wire's segment for the flow graph.
			A level or upright segment looks only at the points of its row or column, so compiling stays fast on large
			boards; a slanted one looks at every point.
		*/
		const rows = new Map();
		const columns = new Map();
		for (const entry of points) {
			const [x, y] = entry[1];
			if (!rows.has(y)) rows.set(y, []);
			rows.get(y).push(entry);
			if (!columns.has(x)) columns.set(x, []);
			columns.get(x).push(entry);
		}
		const segments = [];
		for (const wire of document.wires) {
			const first = this.key(wire.points[0][0], wire.points[0][1]);
			for (let index = 0; index < wire.points.length - 1; index++) {
				const a = wire.points[index];
				const b = wire.points[index + 1];
				const candidates = a[1] === b[1] ? rows.get(a[1]) : a[0] === b[0] ? columns.get(a[0]) : points;
				const stops = [];
				for (const [key, point] of candidates) {
					if (!this.on_segment(point, a, b)) continue;
					join(key, first);
					stops.push({ key: key, point: point, along: Math.abs(point[0] - a[0]) + Math.abs(point[1] - a[1]) });
				}
				stops.sort((left, right) => left.along - right.along);
				for (let stop = 0; stop < stops.length - 1; stop++)
					segments.push({ wire: wire.id, a: stops[stop].key, b: stops[stop + 1].key, from: stops[stop].point, to: stops[stop + 1].point });
			}
		}
		return { find: find, points: points, segments: segments, terminals: terminals };
	}

	/*
		The netlist of a document and the maps the board needs to draw results:
		{ netlist, node_of: key -> node (-1 when the point's node has no device), group_of: key -> the point's group
		(connections), part_nodes, part_elements, open_parts, segments, components, has_ground }.
	*/
	static compile(document) {
		const { find, points, segments, terminals } = this.connections(document);

		// Nodes: ground first, then every other connection that touches a part.
		const ground_roots = new Set();
		const touches = new Map();
		for (const terminal of terminals) {
			const root = find(terminal.key);
			touches.set(root, (touches.get(root) || 0) + 1);
			if (terminal.part.type === "ground") ground_roots.add(root);
		}
		const node_of_root = new Map();
		for (const root of ground_roots) node_of_root.set(root, 0);
		let count = 1;
		const part_nodes = new Map();
		const part_elements = new Map();
		const open_parts = [];
		const elements = [];
		for (const part of document.parts) {
			if (part.type === "ground") continue;
			const roots = Parts.terminals(part).map(([x, y]) => find(this.key(x, y)));
			if (roots.some((root) => touches.get(root) < 2 && !ground_roots.has(root))) {
				open_parts.push(part.id);
				continue;
			}
			const nodes = roots.map((root) => {
				if (!node_of_root.has(root)) node_of_root.set(root, count++);
				return node_of_root.get(root);
			});
			part_nodes.set(part.id, nodes);
			const list = Parts.elements(part, nodes);
			part_elements.set(part.id, list);
			elements.push(...list);
		}
		const node_of = new Map();
		const group_of = new Map();
		for (const key of points.keys()) {
			const root = find(key);
			node_of.set(key, node_of_root.has(root) ? node_of_root.get(root) : -1);
			group_of.set(key, root);
		}

		// The flow graph of each node: its wire segments, with the bridges marked and a spanning tree to sum currents on.
		const components = this.#components(segments, terminals, node_of, part_nodes);
		return { netlist: { node_count: count, elements: elements }, node_of: node_of, group_of: group_of, part_nodes: part_nodes, part_elements: part_elements, open_parts: open_parts, segments: segments, components: components, has_ground: ground_roots.size > 0 };
	}

	/*
		Where the board marks connections (see "Connections" above): a junction dot at every point where three or more
		connections meet, counting each wire piece that leaves the point and each part terminal on it. A wire's end on
		another wire's middle makes three, so a T junction has a dot; a corner, or a wire's end on a terminal, makes two,
		and a crossing is no connection at all, so they have none. And open: the ends of the parts left out of the
		netlist that touch nothing. compiled: compile's result, or null while something is dragged (the dots then come
		from connections, and open is empty). { dots: [[x, y]], open: [[x, y]] }
	*/
	static junctions(document, compiled) {
		const degree = new Map();
		const bump = (key) => degree.set(key, (degree.get(key) || 0) + 1);
		const segments = compiled ? compiled.segments : this.connections(document).segments;
		for (const segment of segments) {
			bump(segment.a);
			bump(segment.b);
		}
		for (const part of document.parts)
			for (const [x, y] of Parts.terminals(part)) bump(this.key(x, y));
		const dots = [];
		for (const [key, count] of degree) {
			if (count >= 3) dots.push(key.split(',').map(Number));
		}
		const open = [];
		for (const part of compiled ? document.parts : []) {
			if (!compiled.open_parts.includes(part.id)) continue;
			for (const [x, y] of Parts.terminals(part)) {
				if ((degree.get(this.key(x, y)) || 0) < 2) open.push([x, y]);
			}
		}
		return { dots: dots, open: open };
	}

	/*
		Current on every wire segment, from the part readings: Map(segment index -> { current, determined }).
		current flows from the segment's from point to its to point. readings: Map(part id -> { current }), the current
		entering each two-terminal part at terminal 0.
	*/
	static flows(compiled, readings) {
		const result = new Map();
		for (const component of compiled.components) {
			const sums = new Map();
			for (const key of component.order) sums.set(key, 0);
			for (const terminal of component.terminals) {
				const reading = readings.get(terminal.part);
				if (!reading) continue;
				// Current into the wires at this point: what the part gives out through this terminal.
				const into_part = terminal.index === 0 ? reading.current : -reading.current;
				sums.set(terminal.key, sums.get(terminal.key) - into_part);
			}
			for (let index = component.order.length - 1; index > 0; index--) {
				const key = component.order[index];
				const link = component.parent.get(key);
				const segment = compiled.segments[link.segment];
				// The subtree below key must send its whole sum to the parent.
				const toward_parent = sums.get(key);
				const current = segment.a === key ? toward_parent : -toward_parent;
				result.set(link.segment, { current: current, determined: component.bridges.has(link.segment) });
				sums.set(link.parent, sums.get(link.parent) + toward_parent);
			}
			for (const index of component.edges)
				if (!result.has(index)) result.set(index, { current: 0, determined: false });
		}
		return result;
	}


	/////////// Helpers

	// The first board: a 5 V source, a switch, 150 Ω and a red LED (about 20 mA when the switch is closed). Tests/bench.js times it: keep it as it is.
	static #led_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		add("dc_voltage", 4, 4, 1, { voltage: 5 });
		add("toggle", 6, 4, 0);
		add("resistor", 12, 4, 0, { resistance: 150 });
		add("led_red", 18, 4, 1);
		add("ground", 4, 8, 0);
		add("ground", 18, 8, 0);
		document.wires = [{ id: "W1", points: [[4, 4], [6, 4]] }, { id: "W2", points: [[10, 4], [12, 4]] }, { id: "W3", points: [[16, 4], [18, 4]] }];
		document.probes = [{ id: "P1", x: 18, y: 4 }];
		return document;
	}

	/*
		The connection rules on one board (roadmap step 2.2). A 5 V rail feeds two branches of 150 Ω and a red LED: the
		first leaves the rail's middle, a T junction with a dot; the second turns down from the rail's end, a corner with
		none. A 3.3 V circuit's wire crosses both branches on its way to a 68 Ω resistor and a third LED: crossings, which
		never connect.
	*/
	static #junctions_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		add("dc_voltage", 4, 4, 1, { voltage: 5 });
		add("ground", 4, 8, 0);
		add("resistor", 16, 8, 1, { resistance: 150 });
		add("led_red", 16, 12, 1);
		add("ground", 16, 16, 0);
		add("resistor", 26, 8, 1, { resistance: 150 });
		add("led_red", 26, 12, 1);
		add("ground", 26, 16, 0);
		add("dc_voltage", 36, 6, 1, { voltage: 3.3 });
		add("ground", 36, 10, 0);
		add("resistor", 8, 10, 1, { resistance: 68 });
		add("led_red", 8, 14, 1);
		add("ground", 8, 18, 0);
		document.wires = [
			{ id: "W1", points: [[4, 4], [26, 4]] },
			{ id: "W2", points: [[16, 4], [16, 8]] },
			{ id: "W3", points: [[26, 4], [26, 8]] },
			{ id: "W4", points: [[36, 6], [8, 6], [8, 10]] }
		];
		return document;
	}

	/*
		A large circuit for the sparse LU (roadmap step 1.4): a 0 to 5 V square wave of 4 ms into 500 sections of 1 kΩ
		in series and 4 pF to ground. The line runs in rows of 25 sections, back and forth, each row's capacitors on a
		ground wire, and each row joined to the next around its end. Probes: the input, and the ends of rows 5, 10, 15
		and 20, after 125, 250, 375 and 500 sections. It opens at 100 % on the start of the line, where its parts can be
		read; Fit shows all of it.
	*/
	static #rc_line_example() {
		const document = this.empty();
		const add = (type, x, y, rotation, values) => {
			const part = Parts.create(type, x, y, document.parts);
			part.rotation = rotation;
			Object.assign(part.values, values || {});
			document.parts.push(part);
		};
		const sections = 500;
		const per_row = 25;
		const pitch = 4;
		const row_height = 8;
		const left = 8;
		const top = 4;
		const right = left + per_row * pitch;
		add("pulse_voltage", left - 6, top, 1, { low: 0, high: 5, period: 4e-3, width: 2e-3, rise: 1e-6, fall: 1e-6, delay: 0 });
		add("ground", left - 6, top + 4, 0);
		const wires = [[[left - 6, top], [left, top]]];
		const probes = [[left, top]];
		for (let row = 0; row < sections / per_row; row++) {
			const y = top + row * row_height;
			const forward = row % 2 === 0;
			for (let index = 0; index < per_row; index++) {
				// The resistor from the section's input to its output, then the capacitor down from its output.
				const input = forward ? left + index * pitch : right - index * pitch;
				const output = forward ? input + pitch : input - pitch;
				add("resistor", Math.min(input, output), y, 0, { resistance: 1000 });
				add("capacitor", output, y, 1, { capacitance: 4e-12 });
			}
			const first = forward ? left + pitch : left;
			const last = forward ? right : right - pitch;
			wires.push([[first, y + 4], [last, y + 4]]);
			add("ground", first, y + 4, 0);
			const end = forward ? right : left;
			if (row % 5 === 4) probes.push([end, y]);
			if (row === sections / per_row - 1) continue;
			const side = forward ? right + 2 : left - 2;
			wires.push([[end, y], [side, y], [side, y + row_height], [end, y + row_height]]);
		}
		document.wires = wires.map((points, index) => ({ id: 'W' + (index + 1), points: points }));
		document.probes = probes.map(([x, y], index) => ({ id: 'P' + (index + 1), x: x, y: y }));
		document.view = { x: 40, y: 40, zoom: 1 };
		return document;
	}

	static #free_id(prefix, items) {
		let number = 1;
		const taken = new Set(items.map((item) => item.id));
		while (taken.has(prefix + number)) number++;
		return prefix + number;
	}

	// Connected pieces of the segment graph, each with a BFS order, its tree links, its bridges and its terminals.
	static #components(segments, terminals, node_of, part_nodes) {
		const adjacency = new Map();
		segments.forEach((segment, index) => {
			for (const [from, to] of [[segment.a, segment.b], [segment.b, segment.a]]) {
				if (!adjacency.has(from)) adjacency.set(from, []);
				adjacency.get(from).push({ to: to, segment: index });
			}
		});
		const bridges = this.#bridges(adjacency);
		const seen = new Set();
		const components = [];
		for (const start of adjacency.keys()) {
			if (seen.has(start)) continue;
			const order = [start];
			const parent = new Map();
			const edges = new Set();
			seen.add(start);
			for (let head = 0; head < order.length; head++) {
				for (const link of adjacency.get(order[head])) {
					edges.add(link.segment);
					if (seen.has(link.to)) continue;
					seen.add(link.to);
					parent.set(link.to, { parent: order[head], segment: link.segment });
					order.push(link.to);
				}
			}
			const members = new Set(order);
			const inside = terminals.filter((terminal) => members.has(terminal.key) && part_nodes.has(terminal.part.id)).map((terminal) => ({ part: terminal.part.id, index: terminal.index, key: terminal.key }));
			components.push({ order: order, parent: parent, edges: edges, bridges: bridges, terminals: inside, node: node_of.get(start) });
		}
		return components;
	}

	// Segment indices that are bridges (Tarjan's lowlink method), so their current is fixed by KCL alone.
	static #bridges(adjacency) {
		const found = new Set();
		const discovery = new Map();
		const low = new Map();
		let time = 0;
		for (const start of adjacency.keys()) {
			if (discovery.has(start)) continue;
			const stack = [{ key: start, via: -1, next: 0 }];
			discovery.set(start, time);
			low.set(start, time);
			time++;
			while (stack.length) {
				const frame = stack[stack.length - 1];
				const links = adjacency.get(frame.key);
				if (frame.next < links.length) {
					const link = links[frame.next++];
					if (link.segment === frame.via) continue;
					if (discovery.has(link.to)) {
						low.set(frame.key, Math.min(low.get(frame.key), discovery.get(link.to)));
						continue;
					}
					discovery.set(link.to, time);
					low.set(link.to, time);
					time++;
					stack.push({ key: link.to, via: link.segment, next: 0 });
					continue;
				}
				stack.pop();
				if (!stack.length) continue;
				const up = stack[stack.length - 1];
				low.set(up.key, Math.min(low.get(up.key), low.get(frame.key)));
				if (low.get(frame.key) > discovery.get(up.key)) found.add(frame.via);
			}
		}
		return found;
	}
}
