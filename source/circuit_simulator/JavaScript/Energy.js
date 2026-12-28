/*
	circuit_simulator: where the energy of an instruction comes from (roadmap step 7.5), without the DOM. The trace knows how much it was (Trace.js); this says what is in that number, whose measurement it is and what is left out.
	DebuggerView.js shows it under the table of the kinds of instructions. Tests/debugger.js tests it.

	Two numbers are known, and they are of different kinds:
	- What the supply gives while something switches (Logic.energy). It is there for what was characterized with the analog engine: transistors that run as switches, by the charge of their capacitances and by what the two of
	  an inverter let through (Switches.js), and blocks that run from timing tables (GateTiming.js), whose edges each have the energy of such an edge on the test bench of roadmap step 6.4, for the slope at the input and the
	  load at the output. So it differs from instruction to instruction.
	- What a chip draws whatever it does: the typical supply current that its datasheet gives and its behavior states (Behavior.js, supply: ICC), which the analog engine has as a resistor at its supply pin (BehaviorBlocks.draw).
	  That is a power, and an instruction's part of it is as large as the time it takes. What switching adds to it no text states.

	Not known, and so left out: gates of a logic family, and blocks that run from a text without a supply current. So are the chips of 74HC and 74HCT: what their datasheets give is the most that they draw while nothing changes, next to nothing, and
	what they take is what they switch. What flows while nothing switches, as from one output into another, is in the first number between
	transistors only: a block with timing tables has nothing but its edges.
*/
class Energy {
	/////////////////////////// Static

	/////////// Variables

	// The kinds of parts that a gate's symbol makes (Logic.js).
	static #gates = new Set(["gate", "tristate", "latch_sr", "latch_d", "flipflop_d", "flipflop_jk"]);


	/////////// APIs

	/*
		What a compiled circuit's energy is made of: { transistors, cards, blocks, gates, silent, chips, resting }. transistors: how many run as switches; cards: the names of their kinds; blocks: how many run from timing tables that have
		energies; gates: how many gates have none; silent: how many blocks run from a text that gives no supply current; chips: those that draw one, [{ node, resistance }]; resting: the same of those whose current is the one at rest.
	*/
	static sources(compiled) {
		const sources = { transistors: 0, cards: [], blocks: 0, gates: 0, silent: 0, chips: [], resting: [] };
		const { elements, logic } = compiled.netlist;
		// Such a resistor has its instance's id and its supply pin's name.
		const drawing = new Set();
		for (const { id, draw, rests, nodes, resistance } of elements) {
			if (!draw) continue;
			sources[rests ? "resting" : "chips"].push({ node: nodes[0], resistance: resistance });
			drawing.add(id.slice(0, id.lastIndexOf('.')));
		}
		const cards = new Set();
		for (const part of logic ? logic.parts : []) {
			if (part.kind === "switches") {
				sources.transistors += part.transistors.length;
				for (const { card } of part.transistors) cards.add(card);
			}
			else if (part.kind === "table") {
				let known = part.arcs.length > 0;
				for (const { energies } of part.arcs)
					if (!energies) known = false;
				sources[known ? "blocks" : "silent"]++;
			}
			else if (part.kind === "behavior" && !drawing.has(part.id)) sources.silent++;
			else if (this.#gates.has(part.kind)) sources.gates++;
		}
		sources.cards = Array.from(cards).sort();
		return sources;
	}

	// What the chips draw at these voltages, node by node: { volts, amperes, watts, rest }, volts the highest at their supply pins; rest: the current of those whose datasheets give only that at rest, which is not in the others.
	static drawn({ chips, resting }, voltages) {
		const drawn = { volts: 0, amperes: 0, watts: 0, rest: 0 };
		for (const { node, resistance } of resting) drawn.rest += (voltages[node] || 0) / resistance;
		for (const { node, resistance } of chips) {
			const voltage = voltages[node] || 0;
			drawn.volts = Math.max(drawn.volts, voltage);
			drawn.amperes += voltage / resistance;
			drawn.watts += voltage * voltage / resistance;
		}
		return drawn;
	}

	// The same in words, a sentence or two for each source and for what is left out. drawn: what the function before gives.
	static told({ transistors, cards, blocks, gates, silent, chips, resting }, { volts, amperes, watts, rest }) {
		const counted = (count, word) => count.toLocaleString("en-US") + ' ' + word + (count === 1 ? '' : 's');
		const list = [];
		const measured = [];
		if (transistors) measured.push("Of " + counted(transistors, "transistor") + " (" + Contention.listed(cards) + "), by the charge of their capacitances and what an inverter of these took in the analog engine at the same slope and load.");
		if (blocks) measured.push("Of " + counted(blocks, "block") + ", by the timing tables of each.");
		if (measured.length) list.push("Switching energy: what the supply gives for each edge. " + measured.join(' '));
		if (chips.length) list.push("Chips' energy: " + counted(chips.length, "chip") + (chips.length === 1 ? " draws " : " draw ") + Units.format(amperes, "ampere", 3) + " at " + Units.format(volts, "volt", 3) + ", whatever happens, by the typical supply current in " + (chips.length === 1 ? "its datasheet" : "their datasheets") + ". That is " + Units.format(watts, "watt", 3) + '.');
		const left = [];
		if (gates) left.push(counted(gates, "gate"));
		if (silent) left.push(counted(silent, "block"));
		if (resting.length) left.push(counted(resting.length, "CMOS chip"));
		if (!left.length) return list;
		const names = Contention.listed(left);
		if (list.length) list.push("Not in it: " + names + ". Nothing here says what they take.");
		else list.push("What an instruction takes is not known: nothing here says it for " + names + ". As switches (Levels, at the bottom) they are transistors, for which it is known.");
		if (resting.length) list.push("While nothing changes " + (resting.length === 1 ? "the CMOS chip draws " : "the CMOS chips draw ") + Units.format(rest, "ampere", 2) + " at the most, by " + (resting.length === 1 ? "its datasheet" : "their datasheets") + "; what a CMOS chip takes is what it switches.");
		return list;
	}
}
