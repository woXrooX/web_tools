/*
	circuit_simulator: what the analog engine does to find a solution, written down while it does it (roadmap step 9.5), so that the page can explain a part, a net or a small circuit (Explanation.js). Without the DOM.

	Nothing here is worked out a second time: every number is one that the solve itself used or found. An Engine that has notes calls them at each iteration of Newton-Raphson, and each device that is asked for tells what it worked with
	(tell, Devices.js) and stamps its equations as always, which the engine passes on (entry, source). Two solves can be explained:
	- the last time point, solved once more from where it began (Engine.retrace), which must find what the run has;
	- the start: the operating point of the circuit as it is now, on an engine of its own, from nothing to its solution.

	SolveNotes.explain(engine, plan): what the page asks for, as plain data. plan: { start, elements, node, groups }: start, whether it is the start; elements, the ids of the netlist's elements that are asked for; or node, a node of the netlist, with
	groups, [[id, ...], ...]: the elements on it, those of one part together. It answers { why } where the last time point cannot be shown again (Engine.retrace), or an element that is asked for is not there ("changed"), or "failed" where there is no solution; else
	{ why: null, start, beside, time, step, order, method, size, whole, options, unknowns, elements, asked, solves, flows, left, meets }.
	beside: whether the run left something out at that time point (the options rest and bypass), so that this is another solve than its own, of everything. time, step, order and method: the time point's, its step null at the start. size: how many unknowns the circuit has. whole: whether every equation of it is noted, as they are for up to most_unknowns. options: the solver's tolerances, { reltol, vntol, abstol, gmin }.
	unknowns: those that the noted equations are of, [{ row, kind, node, owner, name, value }], as Engine.unknown describes each, value at the solution.
	elements: the noted ones, [{ id, kind, reading }], in the netlist's order, each with what it measures at the solution. asked: the places in it of those that the plan asks for.
	solves: each one's { shunt, factor, warming, ok, count, iterations }: the conductance from every node to ground and the part of its sources that it was solved with, for how long its parts warmed up in it, in seconds (Engine.#warm_up), Infinity for all the way and null where they stayed as they were, whether it found a solution, how many iterations it took, and those, or null where there were too many to keep.
	An iteration: { at, elements, cells, rhs, moved }: at, the values of unknowns that its equations are taken at. elements: for each noted one { working, held, open, entries, sources }: working, its own numbers; held, whether it kept its voltage from moving as
	far as the solve before had it; open, whether its current was not yet what that solve took it for; entries, [[row, column, value], ...] and sources, [[row, value], ...], what it adds to the matrix and to the right-hand side.
	cells and rhs: for a whole circuit, its matrix, row after row, and the right-hand side; else null. moved: { of, by, allowed }, the unknown that moved furthest for what it may, in the solve that followed, as Engine.unknown describes it; null for the last one, which is not solved again.
	flows: at the solution, for each noted element [[row, value], ...]: what its own terms of each equation come to: of a node's, the current that leaves it into the element.
	left: for a whole circuit, what the solution leaves of each equation, in the order of the rows; else null.
	meets: for a node, { currents, sum, allowed }: the current that leaves it into each group, as the elements measure it; what they add up to; and how far from 0 that may be, RELTOL times their sizes plus ABSTOL. Else null.
*/
class SolveNotes {
	/////////////////////////// Static

	/////////// Variables

	// The most unknowns a circuit may have for all of its equations to be noted: more than that nobody reads.
	static most_unknowns = 12;

	// How many iterations are kept with all that was noted in them. Of a start that takes more, the first solve and the last ones are.
	static #most_iterations = 120;


	/////////// APIs

	static explain(engine, plan) {
		if (!engine || engine.failure) return { why: "failed" };
		// Of another circuit than the one that runs now.
		for (const ids of [plan.elements || []].concat(plan.groups || []))
			for (const id of ids)
				if (engine.device(id) === null) return { why: "changed" };
		const solved = plan.start ? new Engine(structuredClone(engine.netlist), engine.options) : engine;
		const notes = new SolveNotes(solved, plan);
		if (plan.start) {
			solved.notes = notes;
			const result = solved.operating_point();
			solved.notes = null;
			if (!result.ok) return { why: "failed" };
			notes.close(solved);
		}
		else {
			const why = solved.retrace(notes);
			if (why !== null) return { why: why };
		}
		return notes.#answer;
	}


	/////////////////////////// Object

	/////////// Variables

	// The terms that the device that told last does not add now (tell).
	absent = [];

	// What the page asked for, and what it is told (close).
	#plan = null;
	#answer = null;
	#whole = false;
	// The devices that are asked for, or null for all of them.
	#asked = null;
	// The row of the node that is asked for: of the others' equations nothing is kept then. -1 without one.
	#row = -1;
	#solves = [];
	#kept = 0;
	// The iteration that is being noted, and in it the element that is stamping now, or null.
	#iteration = null;
	#element = null;


	/////////// APIs

	constructor(engine, plan) {
		const { elements = [], node = null, groups = [] } = plan;
		this.#plan = plan;
		this.#whole = engine.unknowns <= SolveNotes.most_unknowns;
		if (this.#whole) return;
		this.#asked = new Set(elements);
		for (const group of node === null ? [] : groups)
			for (const id of group) this.#asked.add(id);
		if (node !== null) this.#row = engine.row(node);
	}

	// A solve begins, with a conductance from every node to ground (Engine's gmin stepping), and with its sources at a part of their values. warming: for how long its parts warm up in it, or null.
	begin(engine, shunt, warming) {
		this.#solves.push({ shunt: shunt, factor: engine.source_factor, warming: warming, ok: false, count: 0, iterations: [] });
	}

	// It ended, with a solution or without.
	ended(ok) {
		this.#solves[this.#solves.length - 1].ok = ok;
	}

	// Has every device stamp its equations, as Engine's own loop does, and notes those of the ones that are asked for.
	load(engine) {
		const solve = this.#solves[this.#solves.length - 1];
		if (!solve) {
			for (const index of engine.devices.keys()) engine.load_noted(index);
			return;
		}
		this.#iteration = { at: engine.solution.slice(), elements: [], cells: null, rhs: null, moved: null };
		for (const [index, device] of engine.devices.entries()) {
			if (this.#asked !== null && !this.#asked.has(device.id)) {
				engine.load_noted(index);
				continue;
			}
			const { limited, unconverged } = engine;
			engine.limited = false;
			engine.unconverged = false;
			this.#element = { working: {}, held: false, open: false, entries: [], sources: [] };
			engine.load_noted(index);
			this.#element.held = engine.limited;
			this.#element.open = engine.unconverged;
			this.#iteration.elements.push(this.#element);
			this.#element = null;
			engine.limited = engine.limited || limited;
			engine.unconverged = engine.unconverged || unconverged;
		}
		solve.count++;
		solve.iterations.push(this.#iteration);
		this.#kept++;
		this.#forget();
	}

	// The equations of an iteration are complete.
	loaded(engine) {
		if (!this.#whole) return;
		const size = engine.unknowns;
		const cells = new Float64Array(size * size);
		if (engine.matrix.pattern) {
			const { starts, rows } = engine.matrix.pattern;
			for (let column = 0; column < size; column++)
				for (let slot = starts[column]; slot < starts[column + 1]; slot++) cells[rows[slot] * size + column] = engine.matrix.values[slot];
		}
		else cells.set(engine.matrix.values);
		this.#iteration.cells = cells;
		this.#iteration.rhs = engine.rhs.slice();
	}

	// What the device that is stamping works with (Devices.js): plain data. absent: the places of those of its terms that it adds at other times but not now (Terms.add_noted).
	tell(working, absent = []) {
		this.absent = absent;
		if (this.#element !== null) this.#element.working = working;
	}

	// What it adds to an entry of the matrix, and to a right-hand side: several times to one is one sum.
	entry(row, column, value) {
		if (this.#element === null || (this.#row >= 0 && row !== this.#row)) return;
		for (const entry of this.#element.entries)
			if (entry[0] === row && entry[1] === column) {
				entry[2] += value;
				return;
			}
		this.#element.entries.push([row, column, value]);
	}

	source(row, value) {
		if (this.#element === null || (this.#row >= 0 && row !== this.#row)) return;
		for (const source of this.#element.sources)
			if (source[0] === row) {
				source[1] += value;
				return;
			}
		this.#element.sources.push([row, value]);
	}

	// The solve is over, and the engine is at its solution: what is measured is measured there. beside: whether the run left something out where this solved everything.
	close(engine, beside = false) {
		this.#answer = Object.assign(this.#told(engine, this.#plan), { beside: beside });
	}

	// The iteration's equations were solved, and lead to next: which unknown moves furthest for what it may (Engine.#newton).
	solved(engine, next) {
		const { reltol, vntol, abstol } = engine.options;
		let most = -1;
		for (let row = 0; row < engine.unknowns; row++) {
			const [before, after] = [engine.solution[row], next[row]];
			const allowed = reltol * Math.max(Math.abs(after), Math.abs(before)) + (engine.unknown_kind(row) === 'v' ? vntol : abstol);
			const part = Math.abs(after - before) / allowed;
			if (part <= most) continue;
			most = part;
			this.#iteration.moved = { of: engine.unknown(row), by: after - before, allowed: allowed };
		}
	}


	/////////// Helpers

	// Lets go of what was noted between the first solve and the last ones, once it is too much.
	#forget() {
		for (let place = 1; this.#kept > SolveNotes.#most_iterations && place < this.#solves.length - 1; place++) {
			const solve = this.#solves[place];
			if (solve.iterations === null) continue;
			this.#kept -= solve.iterations.length;
			solve.iterations = null;
		}
	}

	// What was noted, as the header has it, of an engine that is at the solution.
	#told(engine, plan) {
		const noted = [];
		const asked = [];
		for (const { id, kind } of engine.netlist.elements) {
			if (this.#asked !== null && !this.#asked.has(id)) continue;
			if ((plan.elements || []).includes(id)) asked.push(noted.length);
			noted.push({ id: id, kind: kind, reading: engine.device(id).measure(engine) });
		}
		const { iterations } = this.#solves[this.#solves.length - 1];
		const last = iterations[iterations.length - 1];
		const { rows, unknowns } = this.#unknowns(engine, plan);
		for (const solve of this.#solves)
			for (const iteration of solve.iterations || []) {
				const at = new Float64Array(rows.length);
				for (const [place, row] of rows.entries()) at[place] = iteration.at[row];
				iteration.at = at;
			}
		const running = engine.mode === "tran";
		const { reltol, vntol, abstol, gmin, method } = engine.options;
		return {
			why: null, start: Boolean(plan.start), time: engine.now, step: running ? engine.taken.step : null, order: running ? engine.taken.order : null, method: method,
			size: engine.unknowns, whole: this.#whole, options: { reltol: reltol, vntol: vntol, abstol: abstol, gmin: gmin }, unknowns: unknowns, elements: noted, asked: asked, solves: this.#solves, flows: this.#flows(engine, last), left: this.#left(engine, last), meets: this.#meets(engine, plan)
		};
	}

	// The unknowns that the noted equations are of, in the order of the rows: all of a whole circuit's, else those in an entry of the noted elements, their own equations' and the asked node's.
	#unknowns(engine, plan) {
		const used = new Set();
		if (this.#row >= 0) used.add(this.#row);
		for (const { iterations } of this.#solves)
			for (const { elements } of iterations || [])
				for (const { entries, sources } of elements) {
					for (const [row, column] of entries) used.add(row).add(column);
					for (const [row] of sources) used.add(row);
				}
		const rows = [];
		const unknowns = [];
		for (let row = 0; row < engine.unknowns; row++) {
			if (!this.#whole && !used.has(row)) continue;
			rows.push(row);
			unknowns.push(Object.assign({ row: row, value: engine.solution[row] }, engine.unknown(row)));
		}
		return { rows: rows, unknowns: unknowns };
	}

	#flows(engine, last) {
		const flows = [];
		for (const { entries, sources } of last.elements) {
			const sums = new Map();
			for (const [row, column, value] of entries) sums.set(row, (sums.get(row) || 0) + value * engine.solution[column]);
			for (const [row, value] of sources) sums.set(row, (sums.get(row) || 0) - value);
			flows.push([...sums]);
		}
		return flows;
	}

	#left(engine, last) {
		if (!this.#whole) return null;
		const size = engine.unknowns;
		const left = new Float64Array(size);
		for (let row = 0; row < size; row++) {
			left[row] = last.rhs[row];
			for (let column = 0; column < size; column++) left[row] -= last.cells[row * size + column] * engine.solution[column];
		}
		return left;
	}

	#meets(engine, { node = null, groups = [] }) {
		if (node === null) return null;
		const currents = [];
		let sum = 0;
		let sizes = 0;
		for (const group of groups) {
			let current = 0;
			for (const id of group) {
				const device = engine.device(id);
				const reading = device.measure(engine);
				for (const [place, into] of (reading.currents || [reading.current, -reading.current]).entries()) {
					if (device.nodes[place] !== node) continue;
					current += into;
					sizes += Math.abs(into);
				}
			}
			currents.push(current);
			sum += current;
		}
		return { currents: currents, sum: sum, allowed: engine.options.reltol * sizes + engine.options.abstol };
	}
}
