/*
	circuit_simulator: latches and flip-flops that are made of gates, for the way through a circuit between two edges of its clock (ClockPaths.js). Without the DOM.

	Two NAND gates that feed each other keep a value, and a flip-flop is three or four such pairs. No part of the circuit says so: it is a loop of gates. What such a loop does is tried out here, on its own: with every value of what comes
	into it, in every state that it can rest in, one change after the other, each until all is still. From that comes what the times alone cannot tell:
	- fires: through which of its gates a change goes on while the clock is low, and through which while it is high. In a latch that is shut nothing does.
	- stands: which signals have to be there before an edge of the clock, because coming after it they leave the loop in another state: an enable before the latch opens, and the data only before it shuts, as it follows them as long as it is open.
	- settles: which changes inside have to have come before an edge of the clock, or the loop does not keep what it took: before a latch shuts, that of the second gate of its pair.
	- strobes: which of its nets keep nothing, as an edge of the clock moves them one way and the next one back: the gates in front of a pair, where what it keeps leads back to them.
	How fast one gate is against another is not known here, and it matters where two changes meet. So each change is tried with gates that are all as fast, and again with each gate that moves so slow that it follows only once all else is still. An edge
	of the clock that comes in several times, as by itself and through an inverter, is tried one after the other and all at once.

	A loop (find) is all nets from which a few gates lead back to themselves: two for a pair, three or four with inverters between, or for the first half of an edge-triggered flip-flop. Longer ways back are those of a counter, from its
	flip-flops' outputs to their inputs, and no loop of their own.

	gates: Map(a net -> the gate that drives it: { inputs, value }): inputs: the nets that it reads; value(levels): its output, 0 or 1, by the levels of those, in the same order. Only gates that always drive their net, and no other part does.
*/
class GateLoops {
	/////////////////////////// Static

	/////////// Variables

	// The most gates on the way from a net back to itself.
	static #longest = 4;
	// The most inputs, and the most gates, of one that is tried out.
	static #most = { inputs: 8, gates: 12 };


	/////////// APIs

	// The loops among gates: [Set(nets)].
	static find(gates) {
		const next = new Map();
		const back = new Map();
		const put = (map, from, to) => {
			if (!map.has(from)) map.set(from, new Set());
			map.get(from).add(to);
		};
		for (const [net, { inputs }] of gates)
			for (const input of inputs) {
				if (!gates.has(input)) continue;
				put(next, input, net);
				put(back, net, input);
			}
		const first = new Map();
		const top = (net) => {
			while (first.has(net)) net = first.get(net);
			return net;
		};
		const looped = new Set();
		// A gate and one that it reads are in a loop where a short way leads from the first back to the second: half of the longest way on from the one, and the rest of it back from the other, and where the two meet, they close.
		const half = this.#longest / 2;
		for (const [net, inputs] of back) {
			if (!next.has(net)) continue;
			const ahead = this.#near(next, net, half);
			for (const input of inputs)
				for (const [other, steps] of this.#near(back, input, half - 1)) {
					if (!ahead.has(other) || ahead.get(other) + steps + 1 > this.#longest) continue;
					looped.add(net);
					looped.add(input);
					if (top(net) !== top(input)) first.set(top(net), top(input));
				}
		}
		const loops = new Map();
		for (const net of looped) {
			if (!loops.has(top(net))) loops.set(top(net), new Set());
			loops.get(top(net)).add(net);
		}
		return Array.from(loops.values());
	}

	/*
		What loops do: for each { nets, inside, known, fires, stands, settles, strobes }. nets: the loop's; inside: those with the gates before it, up to where the clock comes in; known: false where it is too large to be tried out or cannot rest. fires:
		Map(a node, 2 * net and one more for its change to 1 -> Map(a node behind it by one gate -> [whether the change goes on there while the clock is low, while it is high])); stands: [Set(nets), Set(nets)], those that have to be there before
		the clock falls, and before it rises; settles: [Set(nodes), Set(nodes)], the changes of the loop's own nets that have to have come by then; strobes: Set(those of its nets that keep nothing).
		loops: find's; given: { gates, own, pairs, moves }: gates: as find takes them; own: Map(a net that the clock itself moves, through gates alone -> its level while the clock is high); pairs: Map(a net -> one that is always the other way, as
		a flip-flop's other output); moves(net): whether a net ever changes while the clock runs. What does not, as a switch, is tried at both of its levels, but never changed.
	*/
	static read(loops, given) {
		const looped = new Map();
		for (const nets of loops)
			for (const net of nets) looped.set(net, nets);
		// The nets that the clock comes to through gates, whatever else decides there too, as behind one that lets it through or not.
		const reached = new Set(given.own.keys());
		let further = true;
		while (further) {
			further = false;
			for (const [net, { inputs }] of given.gates)
				for (const input of reached.has(net) || looped.has(net) ? [] : inputs) {
					if (!reached.has(input)) continue;
					reached.add(net);
					further = true;
					break;
				}
		}
		const cells = [];
		for (const nets of loops) cells.push(new GateLoops(nets, Object.assign({ looped: looped, reached: reached }, given)));
		// Two outputs of one loop, which come into another, are not what they like, but what that loop can rest in: opposite, until it is known, and then what was found. And what they are on the way from one to the other, as both 1 for a moment.
		const rests = new Map();
		const passes = new Map();
		let moved = true;
		while (moved) {
			moved = false;
			for (const cell of cells)
				if (cell.#rest(rests)) moved = true;
		}
		for (const cell of cells) cell.#pass(rests, passes);
		const read = [];
		for (const cell of cells) read.push(cell.#read(rests, passes));
		return read;
	}


	/////////// Helpers

	// The nets that are at most so many gates away from a net, itself too: Map(net -> how many).
	static #near(next, net, most) {
		const near = new Map([[net, 0]]);
		let edge = [net];
		for (let steps = 1; steps <= most; steps++) {
			const further = [];
			for (const one of edge)
				for (const other of next.get(one) || []) {
					if (near.has(other)) continue;
					near.set(other, steps);
					further.push(other);
				}
			edge = further;
		}
		return near;
	}


	/////////////////////////// Object

	/////////// Variables

	#nets = null;
	#gates = null;
	#own = null;
	#pairs = null;
	#moves = null;
	#looped = null;
	// The nets inside, each after those that it reads, but for the loop itself; and those that come in: the clock's own, but for those that others of them make (#made, which are inside too), and all others.
	#inside = [];
	#clocks = [];
	#made = [];
	#others = [];
	#small = false;
	#fires = new Map();


	/////////// APIs

	constructor(nets, { gates, own, pairs, moves, looped, reached }) {
		this.#nets = nets;
		this.#gates = gates;
		this.#own = own;
		this.#pairs = pairs;
		this.#moves = moves;
		this.#looped = looped;
		const seen = new Set();
		// Back from the loop through the gates at which the clock or the loop itself comes in, and through inverters: what drives those comes in.
		const add = (net) => {
			if (seen.has(net)) return;
			seen.add(net);
			const { inputs = [] } = gates.get(net) || {};
			let through = inputs.length === 1;
			for (const input of inputs) through = through || reached.has(input) || nets.has(input);
			if (nets.has(net) || through && !own.has(net) && !looped.has(net)) {
				for (const input of inputs) add(input);
				this.#inside.push(net);
			}
			else (own.has(net) ? this.#clocks : this.#others).push(net);
		};
		for (const net of nets) add(net);
		this.#work_out_clocks();
		this.#small = this.#others.length + this.#clocks.length <= GateLoops.#most.inputs && this.#inside.length <= GateLoops.#most.gates;
	}


	/////////// Helpers

	// One of the clock's nets here that others of them make comes after those, and until then there can be a short pulse where both come in. So it is worked out like the nets inside, and only the others are given.
	#work_out_clocks() {
		const clocks = new Set(this.#clocks);
		const made = this.#made;
		const [asked, done] = [new Set(), new Set()];
		const make = (net) => {
			if (asked.has(net)) return;
			asked.add(net);
			const { inputs = [] } = this.#gates.get(net) || {};
			let whole = inputs.length > 0;
			for (const input of inputs) {
				if (clocks.has(input)) make(input);
				whole = whole && done.has(input);
			}
			done.add(net);
			if (whole) made.push(net);
		};
		for (const net of clocks) make(net);
		for (const net of made) clocks.delete(net);
		this.#clocks = Array.from(clocks);
		this.#inside = made.concat(this.#inside);
	}

	// Finds what the loop can rest in, with what is known of others: rests: Map(a loop's nets -> Set(their levels, as text)). Returns whether that is more than before.
	#rest(rests) {
		if (!rests.has(this.#nets)) rests.set(this.#nets, new Set());
		const known = rests.get(this.#nets);
		const { size } = known;
		if (!this.#small) return false;
		const groups = this.#groups(rests);
		for (const high of [0, 1])
			for (const levels of this.#still(groups, high)) known.add(this.#text(levels));
		return known.size > size;
	}

	// Finds through what the loop goes from one that it can rest in to another. passes: Map(a loop's nets -> Set(those, one after the other, as text with a space between two)).
	#pass(rests, passes) {
		passes.set(this.#nets, new Set());
		if (!this.#small) return;
		const groups = this.#groups(rests, passes);
		const states = [this.#still(groups, 0), this.#still(groups, 1)];
		const { moving } = this.#changes(groups);
		for (const high of [0, 1])
			for (const side of [0, 1])
				for (const levels of states[side])
					for (const change of side === high ? moving : this.#edges(high)) {
						const path = [this.#text(levels)];
						if (this.#settle(levels, change, high, { path: path }) && path.length > 2) passes.get(this.#nets).add(path.join(' '));
					}
	}

	// The changes of what comes in, but for what never does: { moving, passing }: moving: [[[a net, its level]]], each to one of the values of a group; passing: [[such a change]], those that a group goes through one after the other.
	#changes(groups) {
		const [moving, passing] = [[], []];
		for (const { nets, values, paths } of groups) {
			if (!this.#moves(nets[0])) continue;
			for (const value of values) moving.push(this.#change(nets, value));
			for (const path of paths) {
				const steps = [];
				for (const value of path) steps.push(this.#change(nets, value));
				passing.push(steps);
			}
		}
		return { moving: moving, passing: passing };
	}

	#read(rests, passes) {
		const cell = { nets: this.#nets, inside: new Set(this.#inside), known: false, fires: this.#fires, stands: [new Set(), new Set()], settles: [new Set(), new Set()], strobes: new Set() };
		if (!this.#small || !rests.get(this.#nets).size) return cell;
		const groups = this.#groups(rests, passes);
		const { moving, passing } = this.#changes(groups);
		// Each of these is one that it can be in when the power comes on, so all of them count.
		const states = [this.#still(groups, 0), this.#still(groups, 1)];
		cell.known = states[0].length > 0 && states[1].length > 0;
		for (const high of [0, 1]) {
			this.#try_changes(states, moving, high, cell.stands[high]);
			this.#try_passing(states, passing, high);
			this.#try_late(states, moving, high, cell.settles[high]);
		}
		this.#try_clock(states, cell.strobes);
		return cell;
	}

	// The levels that an edge of the clock gives to its nets, up or down: [[[a net, its level]]], to those that come in, and also to all of them at once, as a gate that makes one of the others can be so fast that nothing here follows before it.
	#edges(high) {
		const edge = (nets) => {
			const changes = [];
			for (const net of nets) changes.push([net, high ? this.#own.get(net) : 1 - this.#own.get(net)]);
			return changes;
		};
		return this.#made.length ? [edge(this.#clocks), edge(this.#clocks.concat(this.#made))] : [edge(this.#clocks)];
	}

	// The loop's own levels as text.
	#text(levels) {
		let text = '';
		for (const net of this.#nets) text += levels.get(net);
		return text;
	}

	/*
		What comes in, but for the clock, in groups that change together: [{ nets, values, paths }], values: [[a level for each of the nets]]: the outputs of one other loop, with all that they can be at once, a pair of outputs that are always
		opposite, and any other net by itself; paths: [[such values]], what they go through from one to another.
	*/
	#groups(rests, passes = new Map()) {
		const groups = [];
		const taken = new Set();
		for (const net of this.#others) {
			if (taken.has(net)) continue;
			const loop = this.#looped.get(net);
			const nets = [];
			for (const other of this.#others)
				if (other === net || loop && loop.has(other) || this.#pairs.get(net) === other) nets.push(other);
			for (const one of nets) taken.add(one);
			const several = loop && nets.length > 1;
			// These nets' part of a loop's levels as text.
			const read = (text) => {
				const value = [];
				for (const [place, one] of Array.from(loop).entries())
					if (nets.includes(one)) value[nets.indexOf(one)] = Number(text[place]);
				return value;
			};
			const values = new Map();
			for (const text of several && rests.get(loop) || []) values.set(read(text).join(''), read(text));
			if (!values.size)
				for (const first of [0, 1]) {
					const value = [];
					for (const place of nets.keys()) value.push((first + place) % 2);
					values.set(value.join(''), value);
				}
			const paths = new Map();
			for (const path of several && passes.get(loop) || []) {
				const steps = [];
				for (const text of path.split(' '))
					if (!steps.length || steps.at(-1).join('') !== read(text).join('')) steps.push(read(text));
				if (steps.length > 2) paths.set(steps.join(' '), steps);
			}
			// Of a part's two outputs either can be the first.
			if (!loop && nets.length > 1)
				for (const [from, to] of [[0, 1], [1, 0]])
					for (const both of [0, 1]) paths.set([from, both].join(' '), [[from, to], [both, both], [to, from]]);
			groups.push({ nets: nets, values: Array.from(values.values()), paths: Array.from(paths.values()) });
		}
		return groups;
	}

	// All in which the loop is at rest while the clock is low or high, with each value of what comes in: [Map(net -> level)].
	#still(groups, high) {
		let all = [new Map(this.#edges(high)[0])];
		const states = [{ nets: Array.from(this.#nets), values: [] }];
		for (let state = 0; state < 1 << this.#nets.size; state++) {
			const value = [];
			for (let place = 0; place < this.#nets.size; place++) value.push(state >> place & 1);
			states[0].values.push(value);
		}
		for (const { nets, values } of groups.concat(states)) {
			const more = [];
			for (const levels of all)
				for (const value of values) more.push(new Map([...levels, ...this.#change(nets, value)]));
			all = more;
		}
		const still = [];
		for (const levels of all) {
			let rests = true;
			for (const net of this.#inside) {
				const value = this.#value(net, levels);
				if (this.#nets.has(net)) rests = rests && value === levels.get(net);
				else levels.set(net, value);
			}
			if (rests) still.push(levels);
		}
		return still;
	}

	#value(net, levels) {
		const { inputs, value } = this.#gates.get(net);
		const read = [];
		for (const input of inputs) read.push(levels.get(input));
		return value(read);
	}

	#change(nets, value) {
		const change = [];
		for (const [place, net] of nets.entries()) change.push([net, value[place]]);
		return change;
	}

	// What happens when some nets get other levels while the clock is low or high: the levels once all is still, or null where that never is, as with a set and a reset that let go at once. fires: where it is noted what goes on where, or null; held:
	// a net that stays as it is, whatever its gate reads; slow: one that follows only once all else is still; path: a list that gets what the loop is meanwhile, as text, or null; noted: a set that gets the nets inside that change, or null.
	#settle(levels, changes, high, { fires = null, held = -1, slow = -1, path = null, noted = null } = {}) {
		const now = new Map(levels);
		let moved = new Set();
		for (const [net, level] of changes) {
			if (now.get(net) !== level) moved.add(net);
			now.set(net, level);
		}
		// What the slow one is to become, and what made it so.
		let waits = { value: now.get(slow), causes: [] };
		for (let round = 0; moved.size; round++) {
			if (round > 4 * this.#inside.length) return null;
			const next = new Map();
			const follow = (net, { value, causes }) => {
				next.set(net, value);
				for (const cause of fires ? causes : []) {
					const [from, to] = [2 * cause + now.get(cause), 2 * net + value];
					if (!fires.has(from)) fires.set(from, new Map());
					const behind = fires.get(from);
					if (!behind.has(to)) behind.set(to, [false, false]);
					behind.get(to)[high] = true;
				}
			};
			for (const net of this.#inside) {
				if (net === held) continue;
				const causes = [];
				for (const input of this.#gates.get(net).inputs)
					if (moved.has(input)) causes.push(input);
				const change = { value: causes.length ? this.#value(net, now) : now.get(net), causes: causes };
				if (net === slow && causes.length && change.value !== waits.value) waits = change;
				else if (net !== slow && change.value !== now.get(net)) follow(net, change);
			}
			if (slow >= 0 && !next.size && waits.value !== now.get(slow)) follow(slow, waits);
			moved = new Set(next.keys());
			for (const [net, value] of next) {
				now.set(net, value);
				if (noted) noted.add(net);
			}
			if (path && path.at(-1) !== this.#text(now)) path.push(this.#text(now));
		}
		return now;
	}

	// Tries the edge of the clock that makes it low or high in every state, and after it and before it every change of what comes in. states: those at rest while it is low, and while it is high; moving: those changes; stands: gets the nets with which that is not the same in the end.
	#try_changes(states, moving, high, stands) {
		for (const levels of states[high])
			for (const change of moving) this.#try_slow(levels, change, high);
		for (const levels of states[1 - high])
			for (const edge of this.#edges(high)) {
				this.#try_slow(levels, edge, high);
				const after = this.#settle(levels, edge, high);
				for (const change of after ? moving : []) {
					const late = this.#settle(after, change, high);
					const before = this.#settle(levels, change, 1 - high);
					const in_time = before && this.#settle(before, edge, high);
					if (!late || !in_time || this.#text(late) === this.#text(in_time)) continue;
					for (const [net] of change) stands.add(net);
				}
			}
		// What is worked out from one of these on its way to the loop has to stand as well.
		for (const net of this.#inside)
			for (const input of this.#nets.has(net) ? [] : this.#gates.get(net).inputs)
				if (stands.has(input)) stands.add(net);
	}

	// Tries a change with gates that all take the same time, and with each of those that move so slow that it follows only once all else is still: which of them are faster is not known here.
	#try_slow(levels, change, high) {
		const noted = new Set();
		this.#settle(levels, change, high, { fires: this.#fires, noted: noted });
		for (const net of noted) this.#settle(levels, change, high, { fires: this.#fires, slow: net });
	}

	// Tries what other loops go through, one step after the other: it can make a pulse here.
	#try_passing(states, passing, high) {
		for (const levels of states[high])
			for (const steps of passing) {
				let now = levels;
				for (const step of steps)
					if (now) now = this.#settle(now, step, high, { fires: this.#fires });
			}
	}

	// Tries both edges of the clock in every state. strobes: gets the nets that one of them moves only one way, and the other only back.
	#try_clock(states, strobes) {
		// A bit for each edge and level that it moves a net to.
		const moves = new Map();
		for (const high of [0, 1])
			for (const levels of states[1 - high])
				for (const edge of this.#edges(high)) {
					const after = this.#settle(levels, edge, high);
					for (const net of after ? this.#nets : [])
						if (after.get(net) !== levels.get(net)) moves.set(net, moves.get(net) | 1 << 2 * high + after.get(net));
				}
		for (const [net, ways] of moves)
			if (ways === 0b0110 || ways === 0b1001) strobes.add(net);
	}

	// Tries the same edge after every change with each of the loop's nets so late that all else is still before it follows. settles: gets those changes with which that is not the same in the end as when they come in time.
	#try_late(states, moving, high, settles) {
		const changes = [];
		for (const levels of states[high])
			for (const edge of this.#edges(1 - high)) changes.push([levels, edge]);
		for (const levels of states[1 - high])
			for (const change of moving) changes.push([levels, change]);
		for (const edge of this.#edges(high))
			for (const [levels, change] of changes) {
				const now = this.#settle(levels, change, 1 - high);
				const in_time = now && this.#settle(now, edge, high);
				for (const net of in_time ? this.#inside : []) {
					const node = 2 * net + now.get(net);
					if (now.get(net) === levels.get(net) || settles.has(node)) continue;
					const without = this.#settle(levels, change, 1 - high, { held: net });
					const after = without && this.#settle(without, edge, high, { held: net });
					const follows = after && [[net, this.#value(net, after)]];
					const late = after && this.#settle(after, follows, high);
					if (!late || this.#text(late) !== this.#text(in_time)) settles.add(node);
					else this.#settle(after, follows, high, { fires: this.#fires });
				}
			}
	}
}
