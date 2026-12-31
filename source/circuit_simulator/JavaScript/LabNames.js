/*
	circuit_simulator: what a signal's name in a script means (roadmap step 9.2), without the DOM: a name becomes a probe, as the page has them (Circuit.js, probes), so a script reads what a probe there would. Tests/scripts.js tests it.

	A name alone is a net's, "OUT": its voltage from ground, or, on a net of logic, its value; else a probe's of the circuit, "P1"; else a pin's of a part, "Q1.Base" or "R1.2", for a net without a name. Inside a block the instance comes before it,
	"X1.OUT". With brackets around it, as in SPICE: V(OUT), a voltage, and V(OUT, IN), from one net to another; I(R1), the current into a part at its first pin, and I(Q1, Collector) at another; P(R1), the power that a part takes up;
	speed(M1), torque(M1), angle(M1) and asked_angle(M1), of a motor's shaft; and temperature(Q1), of a chip that warms up from its own power, in °C.
*/
class LabNames {
	/////////////////////////// Static

	/////////// Variables

	static #call = /^(v|i|p|speed|torque|angle|asked_angle|temperature)\s*\((.+)\)$/i;


	/////////// APIs

	/*
		A probe for a name, without an id: { x, y, reference, path } or { kind, part, terminal, path }, as a file has one, or an error. project: the circuit, its blocks bound.
	*/
	static probe(project, name) {
		if (typeof name !== "string" || !name.trim()) throw new Error(`A signal is named by a text, as "OUT" or "I(R1)", not ` + String(name) + '.');
		const text = name.trim();
		const call = this.#call.exec(text);
		if (!call) {
			const net = this.#net(project, text);
			if (net) return this.#at(net);
			for (const probe of project.probes) {
				if (probe.id !== text) continue;
				const own = structuredClone(probe);
				delete own.id;
				return own;
			}
			const pin = this.#pin(project, text);
			if (pin) return this.#at(pin);
			throw this.#unknown(project, text);
		}
		const kind = call[1].toLowerCase();
		const inside = call[2].trim();
		if (kind === 'v') return this.#voltage(project, inside);
		if (kind === 'i') return this.#current(project, inside);
		const found = Blocks.locate(project, inside);
		if (!found || Parts.types[found.part.type].marker) throw new Error("There is no part “" + inside + "” to read in " + text + '.');
		const { path, part } = found;
		const wanted = kind === 'p' ? "power" : kind;
		if (wanted !== "power" && !Parts.has_probed(part.type, wanted)) throw new Error(inside + " has no " + wanted.replace('_', ' ') + (wanted === "temperature" ? " of its own: " + Parts.heated_names() + " have, where the setting heat is on." : ": a motor has."));
		return this.#placed({ kind: wanted, part: part.id }, path);
	}

	// What a probe that the circuit has goes by: { label, names }: how the scope names it, "P1 · OUT", and what a script may call it: "P1", "OUT" or that.
	static called(document, compiled, probe) {
		const label = Circuit.probe_label(compiled, document, probe);
		const names = [probe.id, label];
		if (label.startsWith(probe.id + " · ")) names.push(label.slice(probe.id.length + 3));
		return { label: label, names: names };
	}

	// Whether a net has this name.
	static is_net(project, name) {
		return this.#net(project, name.trim()) !== null;
	}

	// The names of a bus's bits, the lowest first, from the bus's name, "Q[3..0]" or inside a block "X1.Q[3..0]"; null for a name that is no bus's.
	static members(name) {
		const text = name.trim();
		const dot = text.lastIndexOf('.', text.indexOf('['));
		const bus = Buses.parse(text.slice(dot + 1));
		if (!bus) return null;
		const members = [];
		for (const member of Buses.members(bus)) members.push(text.slice(0, dot + 1) + member);
		return members;
	}


	/////////// Helpers

	static #placed(fields, path) {
		return path ? Object.assign(fields, { path: path }) : fields;
	}

	static #at({ x, y, path }) {
		return this.#placed({ x: x, y: y }, path);
	}

	static #voltage(project, inside) {
		const one = this.#point(project, inside, true);
		if (one) return this.#at(one);
		// A name can have a comma itself, as the pin 1,2EN of an L293D: each is tried as the one that parts them.
		const first = inside.indexOf(',');
		for (let comma = first; comma > 0; comma = inside.indexOf(',', comma + 1)) {
			const [to, from] = [this.#point(project, inside.slice(0, comma).trim(), true), this.#point(project, inside.slice(comma + 1).trim(), true)];
			if (!to || !from) continue;
			if (from.ground) return this.#at(to);
			if (to.path !== from.path) throw new Error("V(" + inside + ") reads from one sheet to another. Read both, and take the difference.");
			return this.#placed({ x: to.x, y: to.y, reference: [from.x, from.y] }, to.path);
		}
		// The one of its names that means nothing.
		for (const name of first > 0 ? [inside.slice(0, first).trim(), inside.slice(first + 1).trim()] : [inside])
			if (!this.#point(project, name)) throw this.#unknown(project, name);
		throw this.#unknown(project, inside);
	}

	static #current(project, inside) {
		let found = Blocks.locate(project, inside);
		let pin = null;
		if (!found)
			for (const mark of [',', '.'])
				for (let at = inside.lastIndexOf(mark); at > 0 && !found; at = inside.lastIndexOf(mark, at - 1)) {
					found = Blocks.locate(project, inside.slice(0, at).trim());
					pin = inside.slice(at + 1).trim();
				}
		if (!found || Parts.types[found.part.type].marker) throw new Error("There is no part in I(" + inside + ").");
		const { path, part } = found;
		return this.#placed({ kind: "current", part: part.id, terminal: pin === null ? 1 : LabSheet.pin(part, pin) + 1 }, path);
	}

	// A point of the net that a name means: { x, y, path, ground }, or null. quiet: null too for a part that has no pin of that name, which is an error otherwise.
	static #point(project, name, quiet = false) {
		return this.#net(project, name) || this.#ground(project, name) || this.#pin(project, name, quiet);
	}

	// The net with a name, on the circuit itself or, with an instance before it, inside a block. One that a port of the block names is read at the instance's pin, outside: a chip that runs by its behavior has nothing inside.
	static #net(project, name) {
		const top = this.#named(project.parts, name);
		if (top) return Object.assign(top, { path: '' });
		for (let dot = name.lastIndexOf('.'); dot > 0; dot = name.lastIndexOf('.', dot - 1)) {
			const path = name.slice(0, dot);
			const instance = Blocks.locate(project, path);
			const pin = instance && Blocks.is(instance.part) ? Parts.pin_names(instance.part).indexOf(name.slice(dot + 1)) : -1;
			if (pin >= 0) {
				const [x, y] = Parts.terminals(instance.part)[pin];
				return { x: x, y: y, ground: false, path: instance.path };
			}
			const parts = Blocks.at(project, path) ? Blocks.parts_at(project, path) : null;
			const inner = parts ? this.#named(parts, name.slice(dot + 1)) : null;
			if (inner) return Object.assign(inner, { path: path });
		}
		return null;
	}

	static #named(parts, name) {
		for (const part of parts) {
			if (Parts.net_name(part) !== name) continue;
			const [x, y] = Parts.terminals(part)[0];
			return { x: x, y: y, ground: false };
		}
		return null;
	}

	static #ground(project, name) {
		if (!LabSheet.is_ground(name)) return null;
		for (const part of project.parts) {
			if (part.type !== "ground") continue;
			const [x, y] = Parts.terminals(part)[0];
			return { x: x, y: y, path: '', ground: true };
		}
		return null;
	}

	// A part's pin, by the part, a dot and the pin's name or its place.
	static #pin(project, name, quiet = false) {
		for (let dot = name.lastIndexOf('.'); dot > 0; dot = name.lastIndexOf('.', dot - 1)) {
			const found = Blocks.locate(project, name.slice(0, dot));
			if (!found) continue;
			const index = LabSheet.pin(found.part, name.slice(dot + 1), quiet);
			if (index < 0) return null;
			const [x, y] = Parts.terminals(found.part)[index];
			return { x: x, y: y, path: found.path, ground: false };
		}
		return null;
	}

	// The error for a name that means nothing, with the nets that there are, where they are few.
	static #unknown(project, name) {
		const nets = new Set();
		for (const part of project.parts)
			if (Parts.net_name(part) !== null) nets.add(Parts.net_name(part));
		const list = nets.size && nets.size <= 40 ? " Its nets are " + Array.from(nets).join(", ") + '.' : '';
		return new Error("There is no net, probe or pin “" + name + "” in the circuit." + list);
	}
}
