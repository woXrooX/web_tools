/*
	circuit_simulator: structural checks of a netlist, before it is solved.

	Some circuits have no unique solution, whatever the numbers (the MNA matrix is singular), and some ideal circuits
	ask for an infinite current or voltage when a switch moves. Both are facts about the circuit, not solver failures,
	so they are found from the graph, named in plain words, and shown (protocol: "Failures are shown, never hidden").

	Errors (the circuit is not simulated):
	- no ground: node voltages need a reference node.
	- no DC path to ground: a node reached only through capacitors, current sources or open switches has no DC solution.
	- a loop of voltage sources and closed switches, or one that includes inductors (short circuits at DC). A
	  potentiometer's track at 0 Ω, its wiper at that end of its travel (roadmap step 2.6), is a short as a closed
	  switch is, and its loops are named so. One ideal source whose two ends only conductors join is named as what it
	  is, a short that nothing limits (roadmap step 5.3).
	- a behavioral source whose expression names a net or a part that is not there (problem, Circuit.compile).
	- a resistor whose temperature coefficients leave it no resistance at its temperature (roadmap step 3.4): R (1 +
	  TC1 ΔT + TC2 ΔT²) at 0 or less (Resistor.factor), at its own temperature or the netlist's (temperature, in
	  kelvin; 27 °C when left out).
	Warnings (the circuit runs, and the warning stays visible):
	- a switch that closes a loop of capacitors and voltage sources: an ideal switch gives an impulse of current.
	- a switch whose opening interrupts an inductor's current with no other path: an ideal circuit gives an impulse of voltage.
	- a short that something limits (roadmap step 5.3): a battery, a generator or a bench supply whose two ends only
	  conductors join: wires, closed switches and contacts, tracks at 0 Ω, a breadboard's contacts and rails (parasitic).
	  It runs, at the current its own resistance or its current limit allows, and the message says which. An ohmmeter's
	  test current (test) into a short is a reading, not a fault.

	With { transient: true } (after a switch moves while running), capacitors count as connections, because their
	charge holds the node, and inductor loops are allowed, because an inductor is a short circuit only at DC.
	With { names } (roadmap step 2.4), Map(node -> its name) for the nodes that have one (Circuit.node_texts), every
	message about nodes ends with their nets when one of them has a name: "Nets: MID, node 4." Node 0 is ground. The
	checks of names themselves, a power net that no source drives among them, are Circuit.compile's (name_warnings).

	Hold and timing elements (roadmap step 4.8: a run's start and a timer's clock) and a motor's rotor and field (steps 4.9
	and 4.11), which have no terminals, are no part of the circuit, and are left out here (apart).

	Every check is union-find over the graph whose nodes are circuit nodes and whose edges are devices.
	Netlist elements: { id, kind, nodes, ... } with kind resistor, track (a potentiometer's track: resistance 0 or more),
	capacitor, inductor, contact, coil and winding (a real switch's, a relay's or a motor's, roadmap steps 4.6 and 4.9: always
	a DC path, since an open contact still has its insulation and a coil or a winding its resistance, and never a short), source (type voltage or current), supply, switch (closed true or false), diode, controlled, behavioral, bjt or mosfet. Node 0 is ground.
	Bench instruments (roadmap step 3.2): an ideal ammeter is a 0 Ω track with ammeter set, a short, and its loops are
	named so. A supply (a bench supply, an ohmmeter's test current) is a DC path, as its constant voltage is, but
	closes no loop of voltage sources: across a short, an ideal source or an inductor it holds its current instead, and
	the engine finds that mode (Devices.js). A voltage source with a series resistance (a function generator's output
	resistance) is a DC path and no short.
	Controlled and behavioral sources and transistors (roadmap steps 4.2 and 4.3): one that sets a voltage is a voltage
	source between its first two nodes, an ideal op-amp's output, to ground, among them (its branch's column in the
	matrix is a voltage source's); one that sets a current is a current source; its control nodes conduct nothing, so
	they need a DC path of their own. A bipolar transistor conducts between all three of its terminals (GMIN). A MOSFET
	(roadmap step 4.4) conducts between its drain, source and bulk; its gate takes no current, so it needs a DC path too.
	A logic input and a logic output (roadmap step 6.5), and an input and a half-bridge of a motor driver (step 4.10), each conduct to
	ground and to the net that supplies them, if only GMIN.
*/
class Topology {
	/////////////////////////// Static

	/////////// Variables

	// The kinds of element that join nothing: what only starts a run or watches it, and what only turns.
	static apart = ["hold", "timing", "rotor", "field"];


	/////////// APIs

	// { errors, warnings }, each a list of { message, nodes, elements } where elements are element ids.
	static check(netlist, options = {}) {
		const transient = Boolean(options.transient);
		const errors = [];
		const warnings = [];
		const elements = netlist.elements;
		const count = netlist.node_count;
		if (!elements.length) return { errors: errors, warnings: warnings };

		// An ideal op-amp's output returns to node 0, which is no ground on the board; nor is what the logic's bridges and its own supply return to (roadmap step 6.5).
		let grounded = false;
		for (const element of elements) {
			if (element.kind === "logic_input" || element.kind === "logic_output" || element.implied) continue;
			if ((element.ideal ? [element.nodes[0]].concat(element.nodes.slice(2)) : element.nodes).includes(0)) grounded = true;
		}
		if (!grounded) {
			errors.push({ message: "No ground. Place a ground: node voltages are measured from it.", nodes: [], elements: [] });
			return { errors: errors, warnings: warnings };
		}
		// Temperature (roadmap step 3.4): a resistor whose coefficients leave it no resistance at its temperature.
		const kelvin = typeof netlist.temperature === "number" ? netlist.temperature : Physics.spice_temperature;
		for (const element of elements) {
			if (element.kind !== "resistor" || !(element.tc1 || element.tc2)) continue;
			const temperature = typeof element.temperature === "number" ? element.temperature : kelvin;
			if (Resistor.factor(element.tc1 || 0, element.tc2 || 0, temperature - Physics.spice_temperature) > 0) continue;
			errors.push({ message: element.id + "'s resistance at " + Units.format(Physics.celsius(temperature), "celsius") + " is 0 or less: R (1 + TC1 ΔT + TC2 ΔT²), with its temperature coefficients, which hold only near the temperatures its datasheet gives them for.", nodes: element.nodes.slice(), elements: [element.id] });
		}
		// Roadmap step 4.2: a behavioral source whose expression names what the circuit has not got (Circuit.compile).
		for (const element of elements)
			if (element.problem) errors.push({ message: element.id + "'s expression cannot be used: " + element.problem, nodes: [], elements: [element.id] });
		this.#structure(elements, count, transient, errors, warnings);
		// Net names (roadmap step 2.4): every message about nodes names their nets when one has a name.
		const names = options.names || new Map();
		for (const item of errors.concat(warnings)) {
			if (!item.nodes.some((node) => names.has(node))) continue;
			const nets = item.nodes.filter((node, index) => item.nodes.indexOf(node) === index).map((node) => names.has(node) ? names.get(node) : node === 0 ? "ground" : "node " + node);
			item.message += " Nets: " + nets.join(", ") + '.';
		}
		return { errors: errors, warnings: warnings };
	}

	// The pairs of nodes an element conducts between at DC (see the header), [[a, b]]: none for a capacitor, a current source or an open switch. Circuit.compile asks it too (roadmap step 5.4).
	static dc_pairs(element) {
		return this.#dc_path(element) ? this.#pairs(element) : [];
	}


	/////////// Helpers

	/*
		Shorts that something limits (see the header), into warnings: each names the current its limit allows, E / R of
		the source's own resistance or the supply's current limit. A contact's or a breadboard's few milliohms only
		lower it, so the message says "at most".
	*/
	static #shorts(elements, count, warnings) {
		const sets = this.#sets(count);
		const conductors = [];
		// A breadboard's contacts and rails are no parts to name.
		const unnamed = new Set();
		for (const element of elements) {
			if (!this.#conductor(element)) continue;
			conductors.push(element);
			if (element.parasitic) unnamed.add(element.id);
			this.#join(sets, element.nodes[0], element.nodes[1]);
		}
		for (const element of elements) {
			const supply = element.kind === "supply" && !element.test;
			const source = element.kind === "source" && element.type === "voltage" && element.resistance > 0;
			if ((!supply && !source) || this.#find(sets, element.nodes[0]) !== this.#find(sets, element.nodes[1])) continue;
			const voltage = supply ? element.voltage : this.#peak(element.waveform);
			if (!(voltage > 0)) continue;
			const limit = supply ? "Its current limit holds the current to " + Units.format(element.current, "ampere", 3) + ", and its voltage falls to almost nothing." : "Only its own resistance, " + Units.format(element.resistance, "ohm", 3) + ", limits the current, to at most " + Units.format(voltage / element.resistance, "ampere", 3) + ", and what it drives heats itself.";
			const ids = [element.id];
			for (const id of this.#path(conductors, element.nodes[0], element.nodes[1]))
				if (!unnamed.has(id)) ids.push(id);
			warnings.push({ message: "It is shorted: conductors alone join its two ends. " + limit, nodes: element.nodes.slice(), elements: ids });
		}
	}

	// Whether an element only conducts: a closed switch or contact, a track at 0 Ω, a breadboard's contact or rail.
	static #conductor(element) {
		if (element.kind === "switch") return element.closed;
		if (element.kind === "contact") return element.coil ? element.when === "released" : element.closed;
		if (element.kind === "track") return element.resistance === 0;
		return element.kind === "resistor" && Boolean(element.parasitic);
	}

	// The largest voltage of a source's waveform, either way.
	static #peak(waveform) {
		if (waveform.shape === "sine") return Math.abs(waveform.offset) + Math.abs(waveform.amplitude);
		if (waveform.shape === "pulse") return Math.max(Math.abs(waveform.v1), Math.abs(waveform.v2));
		return Math.abs(waveform.value);
	}

	// Whether a loop is one ideal source and closed switches, or the source alone: its two ends are shorted (roadmap step 5.3).
	static #one_source(elements, loop) {
		let sources = 0;
		for (const element of elements) {
			if (!loop.includes(element.id)) continue;
			if (element.kind === "source") sources++;
			else if (element.kind !== "switch") return false;
		}
		return sources === 1;
	}

	// The checks of the header, into errors and warnings.
	static #structure(all, count, transient, errors, warnings) {
		const elements = [];
		for (const element of all)
			if (!this.apart.includes(element.kind)) elements.push(element);

		// DC paths: everything except capacitors, current sources and open switches. A diode always conducts a little (GMIN).
		const dc = this.#sets(count);
		for (const element of elements)
			if (this.#dc_path(element) || (transient && element.kind === "capacitor")) this.#connect(dc, element);
		const floating = new Map();
		for (const element of elements) {
			for (const node of element.nodes) {
				if (this.#find(dc, node) === this.#find(dc, 0)) continue;
				const root = this.#find(dc, node);
				if (!floating.has(root)) floating.set(root, { nodes: new Set(), elements: new Set() });
				floating.get(root).nodes.add(node);
				floating.get(root).elements.add(element.id);
			}
		}
		for (const group of floating.values()) {
			const reads = elements.some((element) => element.kind === "controlled" && group.elements.has(element.id));
			let gates = false;
			for (const element of elements) {
				if (element.kind !== "mosfet" || !group.elements.has(element.id)) continue;
				gates = true;
				break;
			}
			// A stepper motor's two windings are apart from each other, as a real one's are (roadmap step 4.11).
			let wound = null;
			for (const element of elements)
				if (element.kind === "winding" && typeof element.phase === "number" && group.elements.has(element.id)) wound = element.rotor.slice(0, element.rotor.lastIndexOf('.'));
			const message = transient ? "These connections are cut off: nothing but open switches or current sources reaches them, so their voltage is not defined. In reality stray capacitance would hold it." : "No DC path to ground: these connections reach the rest of the circuit only through capacitors, current sources or open switches, so their DC voltage is not defined." + (reads ? " The inputs of an ideal op-amp or a controlled source take no current, so they give no path." : '') + (gates ? " A MOSFET's gate takes no current, so it gives no path: it needs a resistor or a source that holds it." : '') + (wound === null ? '' : ' ' + wound + "'s two windings do not touch each other, so each needs a path of its own: one that is not used needs one of its ends on ground.");
			errors.push({ message: message, nodes: Array.from(group.nodes), elements: Array.from(group.elements) });
		}

		// Loops of voltage sources and closed switches, then the same with inductors, which are short circuits at DC.
		const loops = this.#sets(count);
		const voltage_like = elements.filter((element) => this.#voltage_like(element));
		for (const element of voltage_like) {
			if (this.#find(loops, element.nodes[0]) === this.#find(loops, element.nodes[1])) {
				const path = this.#path(voltage_like.filter((other) => other !== element), element.nodes[0], element.nodes[1]);
				const loop = [element.id].concat(path);
				const ammeter = voltage_like.some((other) => other.ammeter && loop.includes(other.id));
				const shorted = voltage_like.some((other) => other.kind === "track" && !other.ammeter && loop.includes(other.id));
				let message = "Voltage sources and closed switches form a loop, so the voltages around it contradict each other or the current around it is not defined.";
				if (shorted) message = "A potentiometer turned to the end of its travel is 0 Ω there, a short, and it closes a loop with voltage sources, closed switches or other such shorts, so the voltages around it contradict each other or the current around it is not defined.";
				if (this.#one_source(voltage_like, loop)) message = "It is shorted: conductors alone join its two ends. Nothing limits an ideal source's current, so this circuit has no answer. A real source has a limit: use a battery or a bench supply, or add a resistor in series.";
				if (ammeter) message = "An ideal ammeter is 0 Ω, a short, and it closes a loop with voltage sources, closed switches or other such shorts: the current around it is not defined. An ammeter goes in series with what it measures; the 34461A's shunt would limit the current.";
				if (voltage_like.some((other) => other.ideal && loop.includes(other.id))) message = "An ideal op-amp's output holds its voltage as an ideal source does, and it closes a loop with voltage sources, closed switches or other such outputs, so the current each carries is not defined. A resistor in series with the output separates them.";
				errors.push({ message: message, nodes: element.nodes.slice(0, 2), elements: loop });
				continue;
			}
			this.#join(loops, element.nodes[0], element.nodes[1]);
		}
		this.#shorts(elements, count, warnings);
		const inductors = elements.filter((element) => element.kind === "inductor");
		for (const element of transient ? [] : inductors) {
			if (this.#find(loops, element.nodes[0]) === this.#find(loops, element.nodes[1])) {
				const path = this.#path(voltage_like.concat(inductors).filter((other) => other !== element), element.nodes[0], element.nodes[1]);
				errors.push({ message: "Inductors form a loop with voltage sources, switches or each other. An ideal inductor is a short circuit at DC, so the DC current around this loop is not defined. Real inductors have winding resistance: add it as a resistor in series.", nodes: element.nodes.slice(), elements: [element.id].concat(path) });
				continue;
			}
			this.#join(loops, element.nodes[0], element.nodes[1]);
		}

		// A relay's coil (roadmap step 4.6) and a motor's winding (step 4.9) are inductors to whatever interrupts them. A real contact's resistance bounds the current of a loop it closes.
		const windings = inductors.slice();
		for (const element of elements)
			if (element.kind === "coil" || element.kind === "winding") windings.push(element);
		for (const toggle of elements) {
			if (toggle.kind !== "switch" && toggle.kind !== "contact") continue;
			const real = toggle.kind === "contact";
			// Capacitor and voltage-source loops through this switch.
			const loop = this.#sets(count);
			for (const element of elements) {
				if (element === toggle) continue;
				if (element.kind === "capacitor" || this.#voltage_like(element)) this.#join(loop, element.nodes[0], element.nodes[1]);
			}
			if (!real && this.#find(loop, toggle.nodes[0]) === this.#find(loop, toggle.nodes[1]))
				warnings.push({ message: "This switch closes a loop of capacitors and voltage sources. An ideal switch then needs an infinite current for an instant; in reality only the wiring's resistance limits it. Add a resistor in the loop to model it.", nodes: toggle.nodes.slice(), elements: [toggle.id] });

			// Inductor current with no other path when this switch opens.
			const others = this.#sets(count);
			for (const element of elements) {
				if (element === toggle || windings.includes(element)) continue;
				// A relay's insulation is no path to speak of.
				if (this.#current_like(element) || (element.kind === "resistor" && element.insulation)) continue;
				if ((element.kind === "switch" || element.kind === "contact") && !(element.coil ? element.when === "released" : element.closed)) continue;
				this.#connect(others, element);
			}
			if (windings.length && this.#find(others, toggle.nodes[0]) !== this.#find(others, toggle.nodes[1])) {
				const series = windings.filter((inductor) => this.#find(others, inductor.nodes[0]) !== this.#find(others, inductor.nodes[1]));
				if (series.length)
					warnings.push({ message: "Opening this " + (real ? "contact" : "switch") + " interrupts an inductor's current, and the current has no other path. " + (real ? "Only the contact's insulation is left to carry it, so the simulated voltage spikes to millions of volts (in reality, a spark jumps long before)." : "An ideal circuit then has an infinite voltage spike (in reality, a spark).") + " Add a flyback diode or a resistor across the inductor.", nodes: toggle.nodes.slice(), elements: [toggle.id].concat(series.map((inductor) => inductor.id)) });
			}
		}
	}

	static #dc_path(element) {
		if (element.kind === "capacitor") return false;
		if (this.#current_like(element)) return false;
		if (element.kind === "switch") return element.closed;
		return true;
	}

	// It carries a current whatever its voltage: a current source, or a controlled or behavioral one that sets a current (roadmap step 4.2).
	static #current_like(element) {
		if (element.kind === "source") return element.type === "current";
		return (element.kind === "controlled" || element.kind === "behavioral") && element.output === "current";
	}

	static #voltage_like(element) {
		if (element.kind === "controlled" || element.kind === "behavioral") return element.output === "voltage";
		if (element.kind === "source") return element.type === "voltage" && !(element.resistance > 0);
		if (element.kind === "switch") return element.closed;
		// A potentiometer's track at 0 Ω is a short, as a closed switch is (roadmap step 2.6).
		if (element.kind === "track") return element.resistance === 0;
		return false;
	}

	static #sets(count) {
		const parents = new Int32Array(count);
		for (let node = 0; node < count; node++) parents[node] = node;
		return parents;
	}

	static #find(parents, node) {
		let root = node;
		while (parents[root] !== root) root = parents[root];
		while (parents[node] !== root) {
			const next = parents[node];
			parents[node] = root;
			node = next;
		}
		return root;
	}

	static #join(parents, a, b) {
		const root_a = this.#find(parents, a);
		const root_b = this.#find(parents, b);
		if (root_a !== root_b) parents[root_a] = root_b;
	}

	// The pairs of nodes an element stands between: a transistor's three (roadmap step 4.3), a MOSFET's drain, source and bulk (4.4), otherwise its first two; a controlled source's other two only read a voltage.
	static #pairs(element) {
		const nodes = element.nodes;
		if (element.kind === "mosfet") return [[nodes[0], nodes[2]], [nodes[0], nodes[3]]];
		if (element.kind === "bjt") return [[nodes[0], nodes[1]], [nodes[1], nodes[2]]];
		if (["logic_input", "logic_output", "driver_input", "half_bridge"].includes(element.kind)) return [[nodes[0], nodes[1]], [nodes[0], nodes[2]]];
		return [[nodes[0], nodes[1]]];
	}

	static #connect(parents, element) {
		for (const [a, b] of this.#pairs(element)) this.#join(parents, a, b);
	}

	// Ids of the elements on a path from one node to another through the given elements (breadth first), or [].
	static #path(elements, from, to) {
		const previous = new Map([[from, null]]);
		const queue = [from];
		while (queue.length) {
			const node = queue.shift();
			if (node === to) break;
			for (const element of elements) {
				// Its first two nodes only: a controlled source's others read a voltage.
				const index = element.nodes.indexOf(node);
				if (index < 0 || index > 1) continue;
				const next = element.nodes[1 - index];
				if (previous.has(next)) continue;
				previous.set(next, { node: node, element: element.id });
				queue.push(next);
			}
		}
		if (!previous.has(to)) return [];
		const ids = [];
		for (let step = previous.get(to); step; step = previous.get(step.node)) ids.push(step.element);
		return ids;
	}
}
