/*
	circuit_simulator: the circuit document, and how it becomes a netlist.

	Document: { format, version, parts, wires, probes, settings, view }.
	- parts: see Parts.js. wires: { id, points: [[x, y], ...] } in grid units, straight segments between the points.
	- probes: { id, x, y }: a grid point whose voltage the scope draws.
	- settings: { rate: circuit seconds per wall-clock second, dots, voltages, options: engine tolerances }.

	Connections (compile): a wire is one conductor, so all its points are one node. A part terminal or a wire's end that
	lies anywhere on a wire joins it; two wires that only cross do not join. Terminals on the same grid point join.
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
	static version = 1;

	static settings_defaults = { rate: 1e-3, dots: true, voltages: false, current_scale: 5e-3 };


	/////////// APIs

	static empty() {
		return { format: this.format, version: this.version, parts: [], wires: [], probes: [], settings: Object.assign({ options: {} }, this.settings_defaults), view: null };
	}

	// The first board: a 5 V source, a switch, 150 Ω and a red LED (about 20 mA when the switch is closed).
	static example() {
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
		A document from anywhere (storage, a file), repaired: unknown part types and broken wires are dropped,
		values outside their range or unreadable take the part's default. Never throws.
	*/
	static complete(data) {
		const document = this.empty();
		if (!data || typeof data !== "object") return document;
		const integer = (value) => Number.isFinite(value) ? Math.round(value) : 0;
		for (const item of Array.isArray(data.parts) ? data.parts : []) {
			if (!item || !Parts.types[item.type]) continue;
			const part = Parts.create(item.type, integer(item.x), integer(item.y), document.parts);
			if (typeof item.id === "string" && item.id && !document.parts.some((other) => other.id === item.id)) part.id = item.id;
			part.rotation = ((integer(item.rotation) % 4) + 4) % 4;
			const definition = Parts.types[item.type];
			const values = item.values && typeof item.values === "object" ? item.values : {};
			for (const field of definition.values) {
				const value = values[field.key];
				if (Number.isFinite(value) && value >= field.min && value <= field.max) part.values[field.key] = value;
			}
			if (definition.state && !definition.state.momentary && typeof values[definition.state.key] === "boolean") part.values[definition.state.key] = values[definition.state.key];
			if (definition.valid && definition.valid(part.values)) {
				for (const field of definition.values) part.values[field.key] = field.initial;
			}
			document.parts.push(part);
		}
		for (const item of Array.isArray(data.wires) ? data.wires : []) {
			if (!item || !Array.isArray(item.points)) continue;
			const points = this.simplify(item.points.filter((point) => Array.isArray(point) && point.length === 2).map((point) => [integer(point[0]), integer(point[1])]));
			if (points.length < 2) continue;
			document.wires.push({ id: this.#free_id('W', document.wires), points: points });
		}
		for (const item of Array.isArray(data.probes) ? data.probes : []) {
			if (!item) continue;
			document.probes.push({ id: this.#free_id('P', document.probes), x: integer(item.x), y: integer(item.y) });
		}
		const settings = data.settings && typeof data.settings === "object" ? data.settings : {};
		if (Number.isFinite(settings.rate) && settings.rate > 0) document.settings.rate = settings.rate;
		if (typeof settings.dots === "boolean") document.settings.dots = settings.dots;
		if (typeof settings.voltages === "boolean") document.settings.voltages = settings.voltages;
		if (Number.isFinite(settings.current_scale) && settings.current_scale > 0) document.settings.current_scale = settings.current_scale;
		const options = settings.options && typeof settings.options === "object" ? settings.options : {};
		for (const key of ["reltol", "vntol", "abstol", "chgtol", "gmin", "trtol"])
			if (Number.isFinite(options[key]) && options[key] > 0) document.settings.options[key] = options[key];
		if (data.view && Number.isFinite(data.view.x) && Number.isFinite(data.view.y) && Number.isFinite(data.view.zoom) && data.view.zoom > 0) document.view = { x: data.view.x, y: data.view.y, zoom: data.view.zoom };
		return document;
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
		The netlist of a document and the maps the board needs to draw results:
		{ netlist, node_of: key -> node (-1 when the point's node has no device), part_nodes, part_elements,
		  open_parts, segments, components, has_ground }.
	*/
	static compile(document) {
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
		// Junctions: a registered point anywhere on a wire joins it, and splits the wire's segment for the flow graph.
		const segments = [];
		for (const wire of document.wires) {
			const first = this.key(wire.points[0][0], wire.points[0][1]);
			for (let index = 0; index < wire.points.length - 1; index++) {
				const a = wire.points[index];
				const b = wire.points[index + 1];
				const stops = [];
				for (const [key, point] of points) {
					if (!this.on_segment(point, a, b)) continue;
					join(key, first);
					stops.push({ key: key, point: point, along: Math.abs(point[0] - a[0]) + Math.abs(point[1] - a[1]) });
				}
				stops.sort((left, right) => left.along - right.along);
				for (let stop = 0; stop < stops.length - 1; stop++)
					segments.push({ wire: wire.id, a: stops[stop].key, b: stops[stop + 1].key, from: stops[stop].point, to: stops[stop + 1].point });
			}
		}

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
		for (const key of points.keys()) {
			const root = find(key);
			node_of.set(key, node_of_root.has(root) ? node_of_root.get(root) : -1);
		}

		// The flow graph of each node: its wire segments, with the bridges marked and a spanning tree to sum currents on.
		const components = this.#components(segments, terminals, node_of, part_nodes);
		return { netlist: { node_count: count, elements: elements }, node_of: node_of, part_nodes: part_nodes, part_elements: part_elements, open_parts: open_parts, segments: segments, components: components, has_ground: ground_roots.size > 0 };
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
