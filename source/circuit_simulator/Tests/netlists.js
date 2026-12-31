/*
	circuit_simulator: tests of netlists (roadmap step 9.1), run by run.js in Node.

	Round trips through ngspice. circuits: examples of the tool that Netlist.js writes, a few of them changed so that something happens in them; ngspice-47 ran exactly these texts, and the tool's own
	runs must give the same. texts: SPICE netlists as others write them, which ngspice ran and the tool takes as blocks (Subcircuits.js). What ngspice gave for both is in Files/netlists.json, which
	node Reference/make_netlists.js /path/to/ngspice writes: after a change to the writer, to one of these examples or to a model in them netlists_printed fails until then. And the reference
	netlists (Reference/), as blocks, against what ngspice gave for them (Reference.js).
	And without ngspice: every example whose netlist this tool can read, written, read again and run once more; numbers and names; what is refused and what a note says; the tables that a behavior's text
	becomes, against the behavior itself; and what the import finds in a text, its pins, its parameters and the block it makes.

	Both sides run at RELTOL 1e-4 where nothing else is said, a tenth of the default: at ngspice's own default, 1e-3, its runs in time are off by more than what is looked for here.
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const file_system = require("node:fs");
const path = require("node:path");
const work = require(path.join(__dirname, "work.js"));
const { tools } = require(path.join(__dirname, "draw.js"));

const stored_file = path.join(__dirname, "Files", "netlists.json");

// A part of two terminals in the place of another on the schematic; it is on no breadboard.
function replace(document, id, type, values) {
	for (const part of document.parts)
		if (part.id === id) {
			part.type = type;
			part.values = values;
			delete part.place;
		}
}

// A switch that closes in a run, from what is across it while it is open: a source that falls to 0 V.
function close_at(document, id, volts, time) {
	replace(document, id, "pulse_voltage", { low: volts, high: 0, period: 1000, width: 900, rise: 1e-6, fall: 1e-6, delay: time });
}

function set(document, id, values) {
	for (const part of document.parts)
		if (part.id === id) Object.assign(part.values, values);
}

/*
	The examples, by id; what is not given is the example's own. change(document) is what is done to it first; probes, what is read beside the example's own probes, each a kind, a part and, for a
	current, which end; to and steps, how long it runs in time and in how many steps at least; reltol, on both sides; late, how far apart in time two curves may be, in seconds, a twentieth of a step
	of the run where it is left out; logic, that the nets of its logic are compared, and by how many seconds an edge may be another there.
*/
const circuits = [
	{ id: "scope" },
	{ id: "adjust" },
	{ id: "instruments" },
	{ id: "sources" },
	// The charge that a rectifier has to give back as it turns off: at 1e-4 the two are 0.3 % apart there, at 1e-6 0.01 %.
	{ id: "diodes", reltol: 1e-5 },
	{ id: "transistors", probes: [["current", "Q2", 1], ["power", "Q1"]] },
	{ id: "cmos" },
	// SKY130's transistors, whose models the netlist has with it: ngspice needs no kit for them. A ring has no input that keeps its time, so a picosecond that one side's steps cost it stays.
	{ id: "chip_inverter", reltol: 1e-5 },
	{ id: "chip_ring", to: 4.5e-9, steps: 4500, late: 2e-12 },
	// Two of its thresholds are off, as no run draws them for a netlist.
	{ id: "chip_offset", reltol: 1e-5, change: (document) => { set(document, "M1", { offset: 0.005 }); set(document, "M4", { offset: -0.008 }); } },
	{ id: "blocks" },
	{ id: "parasitics" },
	{ id: "crystal" },
	{ id: "converter", late: 2e-9 },
	// ngspice sets no time points where a line's edge comes back, so it gets steps of 10 ps.
	{ id: "reflections", to: 3e-7, steps: 30000, probes: [["current", "TL3", 3], ["power", "TL3"]] },
	{ id: "monostable", probes: [["power", "U1"]] },
	// ngspice switches a timer's latch up to a step early or late, at every edge anew, and a netlist with one says so: ten times the steps, and as late as one of those.
	{ id: "astable", steps: 10000, late: 1e-6 },
	{ id: "flasher", steps: 10000, late: 1e-3 },
	{ id: "opamps" },
	// A battery with a ripple on it: 9 V ± 1 V at 1 kHz.
	{ id: "regulator", change: (document) => replace(document, "BT1", "sine_voltage", { amplitude: 1, frequency: 1000, offset: 9, phase: 0 }) },
	{ id: "relay", to: 0.03 },
	{ id: "motor", change: (document) => close_at(document, "S1", 6, 0.002), probes: [["torque", "M1"], ["power", "M1"]] },
	{ id: "h_bridge", change: (document) => { close_at(document, "S1", 6, 0.002); close_at(document, "S4", 6, 0.002); } },
	{ id: "motor_speed", probes: [["power", "U1"]] },
	// Its 74LS86 is some nanoseconds slower where its other input is 1, and ngspice has the longer time for both. S2 holds the counter at 0; here it lets go after 2 ms, and the motor makes its steps.
	{ id: "stepper", logic: 1e-8, change: (document) => { set(document, "S1", { closed: false }); replace(document, "S2", "pulse_voltage", { low: 0, high: 5, period: 1000, width: 900, rise: 1e-9, fall: 1e-9, delay: 0.002 }); }, probes: [["power", "M1"]] },
	{ id: "mixed_signal", logic: 1e-9, probes: [["power", "U2"], ["power", "U3"]] },
	{ id: "counter", logic: 1e-9 },
	{ id: "glitches", logic: 1e-9 },
	{ id: "contention", logic: 1e-9 },
	{ id: "adders", logic: 1e-9 },
	// Their clocks are timers: an edge comes when a capacitor's slow ramp gets to a level.
	{ id: "clock", steps: 10000, logic: 1e-4, to: 1, late: 1e-4 },
	{ id: "chips", steps: 10000, logic: 1e-4, to: 1, late: 1e-4 },
	{ id: "eeprom", logic: 1e-9 },
	{ id: "computer", logic: 1e-9, to: 1 },
	{ id: "sweep" },
	{ id: "temperature" },
	{ id: "response" },
	{ id: "tolerances" },
	{ id: "spectrum" },
	{ id: "noise" },
	{ id: "spice_amplifier" },
	// A netlist holds each part at the temperature that its own power has warmed it up to at rest, so here a run begins there and stays there.
	{ id: "heat", change: (document) => { document.settings.heat = "warm"; }, probes: [["power", "U1"], ["power", "Q2"], ["current", "Q1", 1]] }
];

/*
	SPICE netlists as others write them, with what the reader takes (Spice.js): each source's waveform, areas and M, temperatures, a MOSFET's own bulk, a switch, parameters, subcircuits in subcircuits,
	controlled sources of every form. nets: what is compared. jumps: those of them that jump at a moment which no breakpoint marks, so that a run has it somewhere in one of its steps.
*/
const texts = [
	{
		id: "waveforms", to: 0.01, steps: 1000, nets: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K'],
		text: `Every waveform of a source, some into a resistor and a capacitor
V1 A 0 PULSE(0 5 1m 0.2m 0.3m 1m 4m)
R1 A B 1k
C1 B 0 0.5u
V2 C 0 SIN(1 2 300 2m 50 30)
R2 C D 1k
C2 D 0 0.1u
V3 E 0 EXP(0 4 1m 0.5m 5m 1m)
R3 E 0 1k
V4 F 0 PWL(0 0 1m 0 1.5m 3
+ 4m -2 6m 1)
R4 F G 1k
C4 G 0 0.2u
I1 0 H DC 1m PULSE(1m 3m 2m 1u 1u 2m 5m)
R5 H 0 1k
I2 0 K SIN(0 1m 500) AC 1
R6 K 0 2k
.options reltol=1e-4
.tran 10u 10m
.end
`
	},
	{
		id: "bulk", to: 2e-5, steps: 1000, nets: ["S1", "S2", "MID", "LOW"],
		text: `MOSFETs whose bulk is not on their source: the body effect, and a bulk's junction that conducts
.param supply = 5
VDD VDD 0 {supply}
VG G 0 PULSE(0 {supply} 1u 0.5u 0.5u 6u 15u)
M1 VDD G S1 0 NFET W=20u L=2u
RS1 S1 0 10k
CS1 S1 0 20p
M2 0 G S2 VDD PFET W=50u L=2u M=2
RS2 VDD S2 4.7k
CS2 S2 0 20p
* two in series, the upper one's source on the lower one's drain
M3 TOP G MID 0 NFET W=20u L=2u
M4 MID VDD 0 0 NFET W=20u L=2u
RT VDD TOP 5k
* its drain goes below its bulk
V5 X 0 SIN(0 2 200k)
R5 X LOW 1k
M5 LOW 0 0 0 NFET W=20u L=2u
.model NFET NMOS (LEVEL=1 VTO=0.8 KP=50u GAMMA=0.6 PHI=0.7 LAMBDA=0.02 CBD=20f CBS=20f IS=1e-14)
.model PFET PMOS (LEVEL=1 VTO=-0.9 KP=20u GAMMA=0.5 PHI=0.65 LAMBDA=0.03 CBD=40f CBS=40f IS=1e-14)
.options reltol=1e-4
.tran 20n 20u
.end
`
	},
	{
		id: "sizes", to: 1e-5, steps: 1000, nets: ["D1", "D2", "D3", "C1", "C2", "DM", "R1", "RC"],
		text: `Areas, M and temperatures of their own
VIN IN 0 PULSE(0 5 1u 0.2u 0.2u 4u 10u)
R1A IN D1 1k
D1 D1 0 DX
R2A IN D2 1k
D2 D2 0 DX 3 M=2
R3A IN D3 1k
D3 D3 0 DX AREA=2 TEMP=85
VCC VCC 0 12
RB1 IN B1 47k
RC1 VCC C1 1k
Q1 C1 B1 0 QX 2
RB2 IN B2 47k
RC2 VCC C2 1k
Q2 C2 B2 0 0 QX AREA=2 M=2 TEMP=60
RD VCC DM 1k
M1 DM IN 0 0 MX M=3
R1 IN R1 1k M=2
R2 R1 0 1k TC1=4m TC2=1u TEMP=100
R3 IN RC 10k
C3 RC 0 50p M=4
.model DX D (IS=2e-14 RS=5 N=1.05 CJO=4p VJ=0.7 M=0.4 TT=10n BV=60 IBV=10u)
.model QX NPN (IS=1e-14 BF=150 NF=1 VAF=80 IKF=0.05 ISE=1e-13 NE=1.6 BR=3 RB=20 RC=1 RE=0.3 CJE=20p CJC=8p TF=0.4n TR=50n)
.model MX NMOS (VTO=1.5 KP=2m LAMBDA=0.01 RD=2 RS=1 CBD=10p IS=1e-14)
.options reltol=1e-4
.tran 10n 10u
.end
`
	},
	{
		id: "hierarchy", to: 0.002, steps: 1000, nets: ["IN", "OUT", "SUM", "GAIN", "CUR", "TRANS", "LOG", "SW", "SEC", "HELD"], jumps: ["LOG"],
		text: `Subcircuits in subcircuits with parameters, controlled sources of every kind, a switch, coupled coils and .ic
.param r0=1k tau={r0*100n} k='2*3'
.subckt FILTER IN OUT PARAMS: R=1k C=100n
R1 IN OUT {R}
C1 OUT 0 {C}
.ends FILTER
.subckt TWO IN OUT R=2k
X1 IN MID FILTER R={R}
E1 BUF 0 MID 0 1
X2 BUF OUT FILTER PARAMS: R={R/2} C={2*tau/r0}
.ends
VIN IN 0 SIN(0 1 1k)
X1 IN OUT TWO R=1.5k
RL OUT 0 1meg
E2 SUM 0 POLY(2) IN 0 OUT 0 0.5 1 {k/2} 0 0 0.25
RSUM SUM 0 1k
G1 0 GAIN VALUE={V(IN)*2m + V(X1.MID)*1m}
RG GAIN 0 1k
VS IN SENSE 0
RS SENSE 0 1k
F1 0 CUR VS 3
RF CUR 0 1k
H1 TRANS 0 VS 500
RH TRANS 0 1k
B1 LOG 0 V={V(IN) > 0.2 ? LN(1 + V(IN)) : TANH(V(IN))}
RB LOG 0 1k
S1 SW 0 IN 0 SX
RSW IN SW 1k
RL1 SENSE PRI 10
L1 PRI 0 10m
L2 SEC 0 40m
K1 L1 L2 0.95
RSEC SEC 0 10k
CH HELD 0 1u
RH2 HELD 0 1k
.ic V(HELD)=2.5
.model SX SW(VT=0.5 RON=10 ROFF=100k)
.options reltol=1e-4
.tran 2u 2m
.end
`
	},
	{
		id: "common", to: 0.002, steps: 1000, nets: ["IN", "OUT", "VDD", "TAP", "INNER", "OWN"],
		text: `** sch_path: a net of all subcircuits, in the form of xschem's netlists: each ground and supply symbol becomes a .GLOBAL line behind the circuit
**.subckt common
x1 IN OUT follower
x2 OUT TAP divider
x3 IN INNER OWN outer
V1 VDD GND 5
R1 VDD GND 1k
V2 IN GND SIN(2 1 1k)
**.ends
* expanding symbol: follower.sym # of pins=2
.subckt follower A Y
Q1 VDD A Y QF
R1 Y GND 2k
.ends
.subckt divider A Y
R1 A Y 1k
R2 Y GND 1k
C1 VDD Y 100n
.ends
.subckt outer A Y Z
x1 A Y divider
x2 Y Z own
.ends
* A net of its own, GAP, and the ground of all inside a subcircuit of a subcircuit.
.subckt own A Y
R1 A GAP 1k
R2 GAP Y 1k
R3 Y VDD 10k
x1 GAP Y lifted
.ends
.subckt lifted A LOW
R1 A LOW 1k
R2 A GND 10k
.ends
.model QF NPN(IS=1e-15 BF=200)
.GLOBAL GND
.GLOBAL VDD
.options reltol=1e-4
.tran 2u 2m
.end
`
	}
];

// How many points of a run are kept, each in the middle of its part of the run, where no edge at a round time falls; and at most how many of any other analysis.
const points = 150;

/*
	A circuit of the list, as both sides run it: { entry, document, compiled, setup, written, folder's name }, from Netlist.write.
*/
function prepare(lookup, entry) {
	const [circuit, netlist, runs] = [lookup("Circuit"), lookup("Netlist"), lookup("Runs")];
	const document = circuit.example(entry.id);
	if (entry.change) entry.change(document);
	for (const [kind, part, terminal] of entry.probes || []) document.probes.push(Object.assign({ id: 'P' + (document.probes.length + 1), kind: kind, part: part }, terminal ? { terminal: terminal } : {}));
	document.settings.options.reltol = entry.reltol || 1e-4;
	const compiled = circuit.compile(document);
	const setup = document.sweep || runs.initial(document, compiled);
	if (entry.to) setup.time.to = entry.to;
	if (entry.steps) setup.time.steps = entry.steps;
	return { entry: entry, document: document, compiled: compiled, setup: setup, written: netlist.write(document, { title: "* " + entry.id, setup: setup }) };
}

// What ngspice reads the probes as, but for those on logic, whose nets are compared (written.nets), and those that no text can read.
function read_vectors(written) {
	const list = [];
	for (const { text } of written.vectors)
		if (text && text !== '0') list.push(text);
	return list;
}

// What a text says to a simulator, without its comments and what is only shown: its fingerprint (GateBlocks.hash).
function print(lookup, text) {
	const kept = [];
	for (const line of text.split('\n')) {
		if (line === ".control") break;
		if (line && line[0] !== '*') kept.push(line);
	}
	return lookup("GateBlocks").hash(kept.join('\n'));
}

// A value at a time, from a run's points, on the straight line between two of them.
function at(times, values, time) {
	let low = 0;
	let high = times.length - 1;
	if (time <= times[low]) return values[low];
	while (high - low > 1) {
		const middle = (low + high) >> 1;
		if (times[middle] <= time) low = middle;
		else high = middle;
	}
	return times[high] > times[low] ? values[low] + (values[high] - values[low]) * (time - times[low]) / (times[high] - times[low]) : values[high];
}

// The points that are kept of a run.
function kept(times, values, { from, to }) {
	const list = [];
	for (let index = 0; index < points; index++) list.push(at(times, values, from + (to - from) * (index + 0.5) / points));
	return list;
}

// The place of an item in a list by its id, -1 where it is not there.
function place_of(list, id) {
	for (const [index, item] of list.entries())
		if (item.id === id) return index;
	return -1;
}

/*
	A behavior beside its tables (BehaviorTables.read), from its start: 400 times a pin changes, and every output that the behavior knows has to be what the tables give. Returns { compared, found }: how many known
	outputs there were, and the first difference in words, or null. A memory that is only read in the tables is never written here: the behavior starts anew after each change.
*/
function runs_like(program, machine, contents, { outputs, registers, memories, bits, notes }, next) {
	const levels = new Uint8Array(program.inputs.length).fill(2);
	const held = new Map();
	for (const { place, start } of registers) held.set(place, start);
	const kept_words = new Map();
	for (const { memory, contents: words } of memories) kept_words.set(memory, words.slice());
	const letter_of = (place) => {
		const bit = bits[place];
		if (bit.kind === "input") return levels[bit.input] === 3 ? '1' : '0';
		if (bit.kind === "register") return held.get(place);
		for (const { memory, address } of memories) {
			if (memory !== bit.memory) continue;
			const at_word = number_of(address);
			return at_word === null ? 'x' : (kept_words.get(memory)[at_word] || '')[bit.bit] || 'x';
		}
		return 'x';
	};
	// A table's letter now: with unknown bits the one that all their states have, or x.
	const give = (table) => {
		let rows = [0];
		for (const [index, place] of table.bits.entries()) {
			const letter = letter_of(place);
			const more = [];
			for (const row of rows) {
				if (letter !== '0') more.push(row | 1 << index);
				if (letter !== '1') more.push(row);
			}
			rows = more;
		}
		let letter = '-';
		for (const row of rows) {
			const one = table.rows[row];
			if (one === '-') continue;
			if (letter !== '-' && letter !== one) return 'x';
			letter = one;
		}
		return letter;
	};
	// The number whose bits some tables give, the lowest first, or null where one is unknown.
	const number_of = (list) => {
		let number = 0;
		for (const [bit, table] of list.entries()) {
			const letter = give(table);
			if (letter === 'x') return null;
			if (letter === '1') number += 2 ** bit;
		}
		return number;
	};
	// What is to be written into a memory now: [memory, word, its letters], or null.
	const written = ({ memory, write }) => {
		if (give(write.when) !== '1') return null;
		let letters = '';
		for (const table of write.data) letters += give(table);
		return [memory, number_of(write.address), letters];
	};
	const put = (writes) => {
		for (const [memory, word, letters] of writes)
			if (word !== null) kept_words.get(memory)[word] = letters;
	};
	// Sets, resets and memories without a clock, until nothing moves.
	const settle = () => {
		for (let round = 0; round < 100; round++) {
			let moved = false;
			for (const { place, set: ones, reset } of registers)
				for (const [table, letter] of [[ones, '1'], [reset, '0']]) {
					if (!table || held.get(place) === letter) continue;
					const does = give(table);
					if (does === '0' || (does === 'x' && held.get(place) === 'x')) continue;
					held.set(place, does === '1' ? letter : 'x');
					moved = true;
				}
			for (const one of memories) {
				const now = one.write && !one.write.clock ? written(one) : null;
				if (!now || now[1] === null || kept_words.get(now[0])[now[1]] === now[2]) continue;
				put([now]);
				moved = true;
			}
			if (!moved) return;
		}
	};
	const limits = new Float64Array(program.limits.length);
	const moments = new Float64Array(levels.length);
	machine.start(contents);
	machine.settle(levels);
	settle();
	let compared = 0;
	for (let step = 0; step <= 400; step++) {
		if (step) {
			const input = Math.floor(next() * levels.length);
			levels[input] = 5 - levels[input];
			moments[input] = step * 1e6;
			// The edges read what the registers had before any of them moves.
			const [given, writes] = [[], []];
			const comes = (clock) => clock && clock.input === input && levels[input] === (clock.rising ? 3 : 2);
			for (const { place, clock, next: table } of registers)
				if (comes(clock)) given.push([place, give(table)]);
			for (const one of memories) {
				const now = one.write && comes(one.write.clock) ? written(one) : null;
				if (now) writes.push(now);
			}
			for (const [place, letter] of given) held.set(place, letter);
			put(writes);
			settle();
			if (notes.length) {
				machine.start(contents);
				machine.settle(levels);
			}
			else machine.run(levels, moments, limits, () => {});
		}
		for (const [index, { value, enable }] of outputs.entries()) {
			// As Logic has them: 1 unknown, 2 and 3 a 0 and a 1, 4 not driven.
			const theirs = "?x01z"[machine.output(index)];
			if (theirs === 'x') continue;
			const drives = enable ? give(enable) : '1';
			const ours = drives === '0' ? 'z' : drives === '1' ? give(value) : 'x';
			compared++;
			if (ours !== theirs) return { compared: compared, found: program.outputs[index].name + " is " + ours + " and not " + theirs + " after " + step + " changes" };
		}
	}
	return { compared: compared, found: null };
}

// The tests, given lookup (load.js) after the engine, circuit and reference files are loaded.
function tests(lookup) {
	const [analyses, blocks, circuit, engine_class, expression, levels, netlist, parts, reference, runs, spice, subcircuits, topology] = [lookup("Analyses"), lookup("Blocks"), lookup("Circuit"), lookup("Engine"), lookup("Expression"), lookup("Levels"), lookup("Netlist"), lookup("Parts"), lookup("Reference"), lookup("Runs"), lookup("Spice"), lookup("Subcircuits"), lookup("Topology")];
	const { check, same, says, joined } = tools(lookup);

	// What ngspice gave, and each circuit of the list once it is made: several tests ask for them.
	let stored = null;
	const given = () => {
		if (!stored) stored = JSON.parse(file_system.readFileSync(stored_file, "utf8"));
		return stored;
	};
	const made = new Map();
	const circuit_of = (entry) => {
		if (!made.has(entry.id)) made.set(entry.id, prepare(lookup, entry));
		const one = made.get(entry.id);
		blocks.bind(one.document.blocks);
		return one;
	};
	// The entries of the list by the kind of their analysis: "run", or another.
	const entries_of = (in_time) => {
		const list = [];
		for (const entry of circuits)
			if ((circuit_of(entry).setup.analysis === "run") === in_time) list.push(entry);
		return list;
	};

	/*
		The difference between a run here and another one, at the points that are kept of that, against its limit there: a thousandth of the curve's largest value, as much as the curve moves within late
		seconds, and floor. The check is of the point that is closest to its limit, or farthest over it.
	*/
	const curve_check = (label, unit, { times, values }, theirs, stretch, late, floor = 0) => {
		const step = (stretch.to - stretch.from) / theirs.length;
		let largest = 0;
		for (const value of theirs) largest = Math.max(largest, Math.abs(value));
		let worst = null;
		for (const [index, value] of theirs.entries()) {
			const slope = Math.max(index > 0 ? Math.abs(value - theirs[index - 1]) : 0, index < theirs.length - 1 ? Math.abs(theirs[index + 1] - value) : 0) / step;
			const limit = 1e-3 * largest + slope * late + floor;
			const error = Math.abs(at(times, values, stretch.from + step * (index + 0.5)) - value);
			if (!worst || !(error * worst.limit <= worst.value * limit)) worst = { label: label, value: error, limit: limit, unit: unit, passed: error <= limit };
		}
		return worst;
	};

	// One entry of the list in time: a check for each probe.
	const run_checks = (entry) => {
		const { document, compiled, setup, written } = circuit_of(entry);
		const theirs = given().circuits[entry.id].values;
		if (!theirs) return [];
		const outcome = work.finish(lookup, analyses.work(document, compiled, setup));
		if (outcome.problem) return [check(entry.id, false, outcome.problem, "a run")];
		const { result } = outcome.steps[0];
		if (result.failure) return [check(entry.id, false, result.failure.message, "a run")];
		const { time } = setup;
		const checks = [];
		for (const { id, label, text, unit } of written.vectors) {
			if (!text || text === '0') continue;
			checks.push(curve_check(entry.id + ": " + label, unit, { times: result.times, values: result.values[place_of(outcome.view.traces, id)] }, theirs[checks.length], time, entry.late || (time.to - time.from) / time.steps / 20));
		}
		return checks;
	};

	/*
		One entry of the list with another analysis: the largest difference from ngspice's numbers, as a part of the largest number of a sweep or a spectrum, and of each number itself for a
		response or noise, which go over many decades.
	*/
	const analysis_checks = (entry, limit) => {
		const { document, compiled, setup, written } = circuit_of(entry);
		const alone = setup.analysis ? Object.assign({}, setup, { outer: null }) : setup;
		const outcome = work.finish(lookup, analyses.work(document, compiled, alone));
		if (outcome.problem) return [check(entry.id, false, outcome.problem, "an answer")];
		const theirs = given().circuits[entry.id];
		const checks = [];
		// Every point here in order, as rows of { x, values: [[a number, or a response's two] per probe] }.
		const rows = [];
		for (const { result } of outcome.steps) {
			const curve = analyses.of(alone).curve(outcome.view, result);
			for (const [point, x] of curve.x.entries()) {
				const values = [];
				if (result.responses)
					for (const { real, imaginary } of result.responses) values.push([real[point], imaginary[point]]);
				else
					for (const ys of curve.ys) values.push([ys[point]]);
				rows.push({ x: x, values: values });
			}
		}
		const vectors = [];
		for (const vector of written.vectors)
			if (vector.text && vector.text !== '0') vectors.push(vector);
		for (const [index, { id, label, unit }] of vectors.entries()) {
			const place = place_of(outcome.view.traces, id);
			let [worst, largest, compared] = [0, 0, 0];
			if (theirs.spectra) {
				const { real, imaginary } = outcome.steps[0].result.spectra[place];
				for (const [harmonic, size] of theirs.spectra[index].entries()) {
					const line = harmonic * setup.periods;
					// A constant part has a sign there and none here.
					worst = Math.max(worst, Math.abs(Math.hypot(real[line], imaginary[line]) - Math.abs(size)));
					largest = Math.max(largest, Math.abs(size));
					compared++;
				}
				checks.push({ label: entry.id + ": " + label + ", " + compared + " harmonics, of the largest", value: worst / largest, limit: limit, unit: "none", passed: compared > 5 && worst / largest <= limit });
				continue;
			}
			let row = 0;
			for (const [point, x] of theirs.x.entries()) {
				while (row < rows.length && Math.abs(rows[row].x - x) > 1e-9 * Math.max(Math.abs(x), 1e-3)) row++;
				if (row === rows.length) break;
				const mine = rows[row].values[place];
				const [error, size] = theirs.real ? [Math.hypot(mine[0] - theirs.real[index][point], mine[1] - theirs.imaginary[index][point]), Math.hypot(theirs.real[index][point], theirs.imaginary[index][point])] : [Math.abs(mine[0] - theirs.values[index][point]), Math.abs(theirs.values[index][point])];
				worst = Math.max(worst, setup.analysis ? error / size : error);
				largest = Math.max(largest, size);
				compared++;
			}
			const share = setup.analysis ? worst : worst / largest;
			checks.push({ label: entry.id + ": " + label + ", " + compared + " points, " + (setup.analysis ? "of each" : "of the largest"), value: share, limit: limit, unit: "none", passed: compared === theirs.x.length && share <= limit });
		}
		return checks;
	};

	/*
		One entry's logic: for how long at most a net has something else in ngspice than the 0 or the 1 that it has here, without a break. Where it is unknown or off here, ngspice may have anything. Then how
		many changes to a 0 or a 1 there were.
	*/
	const logic_checks = (entry) => {
		const { document, compiled, setup, written } = circuit_of(entry);
		const theirs = given().circuits[entry.id].nets;
		if (!theirs) return [];
		const engine = new engine_class(structuredClone(compiled.netlist), Object.assign({}, document.settings.options));
		engine.operating_point();
		const { logic } = engine.coupling;
		const letter_of = (value) => value === 2 || value === 6 ? '0' : value === 3 || value === 7 ? '1' : 'x';
		const ours = [];
		const every = [];
		for (const [net, value] of logic.nets.entries()) {
			ours.push([[0, letter_of(value)]]);
			every.push(net);
		}
		logic.watch(every);
		logic.on_change = (tick, before) => {
			if (before) return;
			for (const [net, list] of ours.entries()) {
				const letter = letter_of(logic.nets[net]);
				if (list[list.length - 1][1] !== letter) list.push([tick * 1e-12, letter]);
			}
		};
		const { from, to, steps } = setup.time;
		engine.start_transient((to - from) / steps);
		engine.advance(to);
		if (engine.failure) return [check(entry.id, false, engine.failure.message, "a run")];
		let [longest, where, changes] = [0, '', 0];
		for (const [net, name] of written.nets.entries()) {
			if (!name) continue;
			const list = [];
			for (const word of theirs[name].split(' ')) list.push(word.includes(':') ? [Number(word.split(':')[0]), word.split(':')[1]] : [0, word]);
			// Both lists' changes in their order, and how long the two have been apart.
			let [mine, other, since] = [0, 0, null];
			for (const [, letter] of ours[net].slice(1))
				if (letter !== 'x') changes++;
			let time = 0;
			while (time < to) {
				const next = Math.min(mine + 1 < ours[net].length ? ours[net][mine + 1][0] : to, other + 1 < list.length ? list[other + 1][0] : to, to);
				const apart = ours[net][mine][1] !== 'x' && ours[net][mine][1] !== list[other][1];
				if (!apart) since = null;
				else if (since === null) since = time;
				if (apart && next - since > longest) [longest, where] = [next - since, name];
				time = next;
				while (mine + 1 < ours[net].length && ours[net][mine + 1][0] <= time) mine++;
				while (other + 1 < list.length && list[other + 1][0] <= time) other++;
			}
		}
		const limit = entry.logic;
		return [{ label: entry.id + ": the longest that a net differs" + (where ? ", " + where : ''), value: longest, limit: limit, unit: "second", passed: longest <= limit }, check(entry.id + ": changes to a 0 or a 1", changes > 0, changes, "above 0")];
	};

	/*
		A text as a block on a circuit of its own, saved and opened again as a file: { document, compiled, part, problem, notes, node(net), element(name) }, its pins the nets given. options and
		temperature: the circuit's. element: the place of one of the text's own elements, or -1.
	*/
	const as_block = (text, nets, options = {}, temperature = 27) => {
		const { offers, problem } = subcircuits.offers(text);
		if (problem) return { problem: problem };
		let whole = null;
		for (const offer of offers)
			if (offer.kind === "circuit") whole = offer;
		if (!whole) return { problem: "It offers no whole circuit." };
		const taken = subcircuits.values(text, whole, nets);
		if (taken.problem) return { problem: taken.problem };
		const draft = circuit.empty();
		Object.assign(draft.settings.options, options);
		draft.settings.temperature = temperature;
		const block = subcircuits.make(draft, taken.name, taken.values);
		blocks.bind(draft.blocks);
		draft.parts.push(parts.create(blocks.type_of(block.id), 20, 20, draft.parts));
		const { document } = circuit.read(JSON.parse(JSON.stringify(draft)));
		const [part] = document.parts;
		const compiled = circuit.compile(document);
		const [error] = topology.check(compiled.netlist).errors;
		const names = parts.pin_names(part);
		const ends = parts.terminals(part);
		const element = (name) => {
			for (const [index, { id }] of compiled.netlist.elements.entries())
				if (id.toLowerCase().endsWith('.' + name.toLowerCase())) return index;
			return -1;
		};
		return { document: document, compiled: compiled, part: part, problem: error ? error.message : null, notes: subcircuits.read(taken.values).notes, node: (net) => circuit.probe_node(compiled, ...ends[names.indexOf(net)]), element: element };
	};
	// A compiled circuit's run in time, what terms read: { times, values } or { problem }.
	const record = (compiled, options, terms, stretch, max_step) => {
		const recording = lookup("Recording");
		const probes = [];
		for (const [index, list] of terms.entries()) probes.push({ id: 'P' + index, terms: list });
		const own = new recording({ key: 1, netlist: structuredClone(compiled.netlist), options: Object.assign({}, options), max_step: max_step, from: stretch.from, to: stretch.to, probes: probes, lines: null });
		const pieces = [own.go(1000)];
		while (!pieces[pieces.length - 1].done) pieces.push(own.go(1000));
		const { times, values, failure } = recording.join(pieces);
		return failure ? { problem: failure.message } : { times: times, values: values };
	};

	return [
		{
			id: "netlists_printed", group: "Netlists", title: "The texts that ngspice ran are those that the tool writes now",
			about: "Each circuit of the list, written now, has the fingerprint of the text whose results are kept (Files/netlists.json): when one differs, run node Reference/make_netlists.js /path/to/ngspice. And between them the circuits have every kind of element that the engine has.",
			run: () => {
				const checks = [];
				const kinds = new Set();
				for (const [group, entries] of [["circuits", circuits], ["texts", texts]])
					for (const entry of entries) {
						const { text, compiled } = group === "circuits" ? { text: circuit_of(entry).written.text, compiled: circuit_of(entry).compiled } : { text: entry.text, compiled: null };
						const kept_print = (given()[group][entry.id] || { print: "none" }).print;
						if (print(lookup, text) !== kept_print) checks.push(same(entry.id + "'s text", print(lookup, text), kept_print));
						if (compiled)
							for (const { kind } of compiled.netlist.elements) kinds.add(kind);
					}
				checks.push(same("Texts that are another now", checks.length, 0));
				const missing = [];
				for (const kind of Object.keys(engine_class.value_keys))
					if (!kinds.has(kind)) missing.push(kind);
				checks.push(same("Kinds of elements that no circuit of the list has", missing.join(", ") || "none", "none"));
				return checks;
			}
		},
		{
			id: "netlists_time", group: "Netlists", title: "Circuits in time, as ngspice runs their netlists",
			about: "Examples of every part, written as netlists that ngspice-47 ran: each probe within a thousandth of its largest value, plus what the curve moves within a twentieth of a step.",
			run: () => {
				const checks = [];
				for (const entry of entries_of(true)) checks.push(...run_checks(entry));
				return checks;
			}
		},
		{
			id: "netlists_logic", group: "Netlists", title: "Logic, as ngspice's digital parts run it",
			about: "Every net of the logic of ten examples, the reference computer for a second among them: where it is a 0 or a 1 here it is that in ngspice, except for some nanoseconds at its edges.",
			run: () => {
				const checks = [];
				for (const entry of circuits)
					if (entry.logic) checks.push(...logic_checks(entry));
				return checks;
			}
		},
		{
			id: "netlists_analyses", group: "Netlists", title: "Sweeps, responses, noise and spectra, as ngspice has them",
			about: "The same netlists with ngspice's .dc, .ac, .noise and fourier.",
			run: () => {
				const checks = [];
				// ngspice's noise adds up its sources in another order and its fourier interpolates.
				const limits = { ac: 1e-4, noise: 3e-4, spectrum: 1e-4 };
				for (const entry of entries_of(false)) checks.push(...analysis_checks(entry, limits[circuit_of(entry).setup.analysis] || 1e-4));
				return checks;
			}
		},
		{
			id: "netlists_texts", group: "Netlists", title: "SPICE netlists as blocks, against ngspice",
			about: "Five netlists as others write them, each a block here: every waveform, a MOSFET's own bulk, areas, M and temperatures, parameters, subcircuits in subcircuits, controlled sources, a switch, coupled coils and .ic, and the nets that all subcircuits have in common (.global).",
			run: () => {
				const checks = [];
				for (const entry of texts) {
					const block = as_block(entry.text, entry.nets, { reltol: 1e-4 });
					if (block.problem) {
						checks.push(check(entry.id, false, block.problem, "a block"));
						continue;
					}
					const terms = [];
					for (const net of entry.nets) terms.push([{ node: block.node(net), sign: 1 }]);
					const stretch = { from: 0, to: entry.to };
					const run = record(block.compiled, block.document.settings.options, terms, stretch, entry.to / entry.steps);
					if (run.problem) {
						checks.push(check(entry.id, false, run.problem, "a run"));
						continue;
					}
					const step = entry.to / entry.steps;
					for (const [index, net] of entry.nets.entries()) {
						const late = entry.jumps && entry.jumps.includes(net) ? step : step / 20;
						checks.push(curve_check(entry.id + ": " + net, "volt", { times: run.times, values: run.values[index] }, given().texts[entry.id].values[index], stretch, late));
					}
				}
				return checks;
			}
		},
		{
			id: "netlists_references", group: "Netlists", title: "Every reference netlist as a block, against ngspice",
			about: "The netlists of the validation (Reference/) that run in time or stand at rest, each taken by the import as a person's file is, its nets the block's pins, saved, opened again and run: within the limits of the validation.",
			run: () => {
				const checks = [];
				let compared = 0;
				for (const [name, data] of Object.entries(reference.data)) {
					if (data.analysis !== "tran" && data.analysis !== "op") continue;
					const nets = [];
					for (const vector of Object.keys(data.values)) {
						const [, net] = /^v\((.+)\)$/i.exec(vector) || [];
						if (net) nets.push(net);
					}
					const options = {};
					if (name.endsWith("_gear")) options.method = "gear";
					const block = as_block(data.netlist, nets.length ? nets : [subcircuits.offers(data.netlist).nets[0]], options);
					if (block.problem) {
						checks.push(check(name, false, block.problem, "a block"));
						continue;
					}
					const terms = [];
					for (const vector of Object.keys(data.values)) {
						const [, net] = /^v\((.+)\)$/i.exec(vector) || [];
						const [, source] = /^i\((.+)\)$/i.exec(vector) || /^(.+)#branch$/i.exec(vector) || [];
						terms.push(net ? [{ node: block.node(net), sign: 1 }] : [{ element: block.element(source), quantity: "current", sign: 1 }]);
					}
					const at_rest = data.analysis === "op";
					const run = record(block.compiled, block.document.settings.options, terms, { from: 0, to: at_rest ? 1e-9 : data.stop }, at_rest ? 1e-9 : data.max_step);
					if (run.problem) {
						checks.push(check(name, false, run.problem, "a run"));
						continue;
					}
					// How close its values are to their limits, that of the point where they are closest.
					let share = 0;
					for (const [index, theirs] of Object.values(data.values).entries()) {
						if (at_rest) {
							share = Math.max(share, Math.abs(run.values[index][0] - theirs) / (5e-6 * Math.abs(theirs) + 1e-9));
							continue;
						}
						const { times } = run;
						const ours = run.values[index];
						const step = data.stop / (data.points - 1);
						let largest = 0;
						for (const value of theirs) largest = Math.max(largest, Math.abs(value));
						let first = 0;
						for (const [point, value] of theirs.entries()) {
							const time = point * step;
							const slope = Math.max(point > 0 ? Math.abs(value - theirs[point - 1]) : 0, point < theirs.length - 1 ? Math.abs(theirs[point + 1] - value) : 0) / step;
							const off = Math.abs(at(times, ours, time) - value) / (2e-3 * largest + slope * data.max_step);
							// The slope between two points says nothing of an edge that is far shorter: there it is enough that the run has the value within a step of its moment.
							const near = [at(times, ours, time - data.max_step), at(times, ours, time + data.max_step)];
							while (first < times.length && times[first] < time - data.max_step) first++;
							for (let place = first; place < times.length && times[place] <= time + data.max_step; place++) near.push(ours[place]);
							const out = Math.max(Math.min(...near) - value, value - Math.max(...near), 0) / (2e-3 * largest);
							share = Math.max(share, Math.min(off, out));
						}
					}
					checks.push(check(name + ", of its limit", share <= 1, share, 1));
					compared++;
				}
				checks.push(check("Netlists compared", compared >= 39, compared, "39 or more"));
				return checks;
			}
		},
		{
			id: "netlists_again", group: "Netlists", title: "Written, read again and run once more",
			about: "Every example is written as a netlist. Those without digital parts are taken as a block again, their nets its pins, and give the same voltages in time here, but for the last digits; those with digital parts are refused, with the reason.",
			run: () => {
				const checks = [];
				let [compared, refused] = [0, 0];
				for (const { id } of circuit.examples) {
					// 500 sections take a while.
					if (id === "rc_line") continue;
					let entry = { id: id };
					for (const one of circuits)
						if (one.id === id && one.change) entry = one;
					const document = circuit.example(id);
					if (entry.change) entry.change(document);
					// At the default RELTOL two runs of a circuit that switches are as far apart as what is looked for here, whatever their netlists.
					document.settings.options.reltol = 1e-4;
					// What runs as switches or from measured times is written as its transistors, so it runs as those here too.
					for (const sheet of [document].concat(document.blocks))
						for (const part of sheet.parts)
							if (part.level === "switch" || part.level === "gate") levels.set(part, blocks.of(document, part), levels.drawn);
					const compiled = circuit.compile(document);
					const setup = runs.initial(document, compiled);
					const written = netlist.write(document, { title: id, setup: setup });
					if (written.problem) {
						checks.push(check(id, false, written.problem, "a netlist"));
						continue;
					}
					const nets = [];
					const probes = [];
					for (const { text, terms } of written.vectors) {
						const [, high, low] = /^v\(([^(),]+)(?:, ([^(),]+))?\)$/.exec(text || '') || [];
						if (!high) continue;
						for (const net of [high, low])
							if (net && !nets.includes(net)) nets.push(net);
						probes.push({ terms: terms, high: high, low: low });
					}
					// The reader takes a part's own temperature (TEMP), and none that counts from the circuit's (DTEMP), which a part that has warmed up is written with.
					const [start, ...rises] = written.text.split(" dtemp=");
					let text = start;
					for (const rest of rises) text += " temp=" + (document.settings.temperature + Number.parseFloat(rest)) + rest.replace(/^\S+/, '');
					const { offers, problem } = subcircuits.offers(text);
					if (/^A\.|\nA\./.test(text)) {
						refused++;
						if (!/XSPICE/.test(problem)) checks.push(says(id + ", with digital parts, is refused", problem, "XSPICE"));
						continue;
					}
					if (problem || !offers.length) {
						checks.push(check(id, false, problem, "a circuit"));
						continue;
					}
					if (!probes.length) continue;
					const block = as_block(text, nets, document.settings.options, document.settings.temperature);
					if (block.problem) {
						checks.push(check(id, false, block.problem, "a block"));
						continue;
					}
					const [ours, theirs] = [[], []];
					for (const { terms, high, low } of probes) {
						ours.push(terms);
						const list = [{ node: block.node(high), sign: 1 }];
						if (low) list.push({ node: block.node(low), sign: -1 });
						theirs.push(list);
					}
					const { from, steps } = setup.time;
					// A ring has no input that keeps its time: what rounding does to one step shifts every edge after it. Its first six periods are compared.
					const to = id === "chip_ring" ? 2.6e-9 : setup.time.to;
					const max_step = (to - from) / steps;
					const [one, other] = [record(compiled, document.settings.options, ours, { from: from, to: to }, max_step), record(block.compiled, block.document.settings.options, theirs, { from: from, to: to }, max_step)];
					if (one.problem || other.problem) {
						checks.push(check(id, false, one.problem || other.problem, "a run"));
						continue;
					}
					let worst = null;
					for (const index of probes.keys()) {
						const found = curve_check(id, "volt", { times: other.times, values: other.values[index] }, kept(one.times, one.values[index], { from: from, to: to }), { from: from, to: to }, max_step / 20, engine_class.defaults.vntol);
						if (!worst || found.value * worst.limit > worst.value * found.limit) worst = found;
					}
					checks.push(Object.assign(worst, { label: id + ", " + probes.length + " voltages, the one closest to its limit" }));
					compared++;
				}
				checks.push(check("Examples compared", compared >= 25, compared, "25 or more"));
				checks.push(check("Examples with digital parts", refused >= 14, refused, "14 or more"));
				return checks;
			}
		},
		{
			id: "netlists_numbers", group: "Netlists", title: "Numbers, names and long lines",
			about: "A number comes back from its text as the same double; names that differ only in capitals, or in signs that SPICE has no use for, stay apart; a part whose first letter is another kind's in SPICE gets the one it needs; and a long line goes on in the next one.",
			run: () => {
				const checks = [];
				const wrong = [];
				let state = 1;
				const next = () => {
					state = state * 16807 % 2147483647;
					return state / 2147483647;
				};
				let count = 0;
				const numbers = [0, 1, -1, 10, 100, 1000, 999.999, 0.1, 0.01, 0.001, 0.33, 4.7e3, 2.2e6, 1e6, 1.5e-6, 100e-9, 2.2e-12, 1e-15, 5e-324, 1e300, 6.02214076e23, 1.380649e-23, -2.5e-3, 123456789012345];
				for (let round = 0; round < 3000; round++) numbers.push(Number(((next() - 0.5) * 10 ** Math.floor(next() * 40 - 20)).toPrecision(1 + Math.floor(next() * 15))));
				for (const value of numbers) {
					count++;
					const text = netlist.number(value);
					const { value: back } = expression.number(text) || { value: null };
					if (back !== value) wrong.push(value + " as " + text + " is " + back);
				}
				checks.push(same(count + " numbers written and read again, wrong", wrong.slice(0, 3).join("; ") || "none", "none"));
				for (const [value, text] of [[4700, "4.7k"], [1e6, "1meg"], [1e-7, "100n"], [2.2e-12, "2.2p"], [0.05, "0.05"], [-3.3, "-3.3"], [1e-3, "1m"], [2.5e13, "25t"], [1e-18, "1e-18"]]) checks.push(same("The number " + value, netlist.number(value), text));

				const document = joined([
					["dc_voltage", { voltage: 5 }, ["Out", "ground"]],
					["resistor", { resistance: 1000 }, ["Out", "OUT"]],
					["resistor", { resistance: 2000 }, ["OUT", "ground"]],
					["resistor", { resistance: 3000 }, ["+5 V", "Out"]],
					["resistor", { resistance: 3000 }, ["+5 V", "ground"]],
					["resistor", { resistance: 4000 }, ["+5_V", "ground"]],
					["resistor", { resistance: 5000 }, ["+5_V", "gnd"]],
					["resistor", { resistance: 6000 }, ["gnd", "ground"]],
					["toggle", { closed: true }, ["Out", "OUT"]],
					["battery_9v", {}, ["Out", "ground"]],
					["zener_1n4733a", {}, ["ground", "Out"]]
				]);
				const { text, problem } = netlist.write(document, { title: "names", setup: "op" });
				checks.push(same("Its problem", problem, null));
				// Each line that is a part's: its name and what follows it.
				const lines = new Map();
				let doubled = 0;
				for (const line of text.split('\n').slice(1)) {
					if (line.startsWith(".model")) break;
					if (!/^[A-Za-z]/.test(line)) continue;
					const [name, ...rest] = line.split(' ');
					for (const other of lines.keys())
						if (other.toLowerCase() === name.toLowerCase()) doubled++;
					lines.set(name, rest.join(' '));
				}
				checks.push(same("Names given twice", doubled, 0), same("Two nets that differ in capitals", lines.get("R1"), "Out OUT_2 1k"), same("A net with signs that SPICE has other uses for", lines.get("R3"), "n_5_V Out 3k"), same("Another that becomes the same", lines.get("R5"), "n_5_V_2 0 4k"), same("A net named as SPICE names its ground", lines.get("R7"), "gnd_2 0 6k"));
				checks.push(same("A switch, whose letter is another part's in SPICE", lines.get("V.S1"), "Out OUT_2 0"), same("A battery: what drives it", lines.get("V.BT1"), "BT1_emf 0 dc 9.6"), same("and what is in its way", lines.get("R.BT1.out"), "Out BT1_emf 1.812"), same("A part of two diodes: the second", lines.get("D.D1.DZ"), "n6 0 1N4733A_2"));

				// 60 terms on one source: the line is folded, and what it says comes back.
				const long = [];
				for (let index = 1; index <= 60; index++) long.push(index + "*sin(" + index + "*time)");
				const one = joined([["behavioral", { expression: long.join(" + ") }, ['A', "ground"]], ["resistor", { resistance: 1000 }, ['A', "ground"]]]);
				const folded = netlist.write(one, { title: "long", setup: "op" });
				checks.push(same("A long expression's problem", folded.problem, null));
				let most = 0;
				for (const line of folded.text.split('\n')) most = Math.max(most, line[0] === '*' ? 0 : line.length);
				checks.push(check("The longest line, in characters", most <= 200, most, 200));
				checks.push(check("Its pieces", folded.text.split("\n+ ").length > 5, folded.text.split("\n+ ").length, "above 5"));
				return checks;
			}
		},
		{
			id: "netlists_notes", group: "Netlists", title: "What a netlist says of itself, and what has none",
			about: "What is another way in ngspice or is left out is said, once, and stands in the text as a comment; and what cannot be written gives a reason and no text. The circuit is as it was before.",
			run: () => {
				const checks = [];
				const told = (id, words, change = null, options = {}) => {
					const document = circuit.example(id);
					if (change) change(document);
					const before = JSON.stringify(document);
					const { text, notes, problem } = netlist.write(document, Object.assign({ title: id }, options));
					const all = notes.join('\n');
					checks.push(says(id, problem === null ? all : problem, words));
					let missing = 0;
					for (const note of notes)
						if (text && !text.includes("\n* Note: " + note + '\n')) missing++;
					if (missing || new Set(notes).size !== notes.length || JSON.stringify(document) !== before) checks.push(check(id + ": every note once in the text, and the circuit as it was", false, missing + " missing, " + (notes.length - new Set(notes).size) + " twice", "neither"));
				};
				told("relay", "its contacts bounce here");
				told("opamps", "an ideal op-amp's gain is infinite");
				told("motor_speed", "where its friction holds it still, it creeps in ngspice");
				told("flasher", "U1: its latch switches up to one of ngspice's steps in time early or late");
				told("levels", "run at the gate level here, from measured times. The netlist has the transistors.");
				told("flipflop", "as switches here. The netlist has what is drawn: transistors");
				told("counter", "What is unknown (X) in the logic here can be a 0 or a 1 in ngspice");
				told("eeprom", "of 2048 words, is only read");
				told("tolerances", "what it is repeated for is left out");
				told("stepper", "P1 · M1 angle asked for is left out");
				// Too hot for ngspice: the circuit, a part, and only where a sweep of the temperature gets to. A potential of 0.6 V at 27 °C, a MOSFET's PHI, falls to 10 mV at 273.6 °C, and 0.7 V, those of the LM7805's transistors, at 355.8 °C.
				const heated = (id, change) => {
					const document = circuit.example(id);
					change(document);
					for (const note of netlist.write(document, {}).notes)
						if (note.startsWith("SPICE's formula")) return note;
					return "none";
				};
				const at = (celsius) => (document) => document.settings.temperature = celsius;
				const hot = (names) => "SPICE's formula takes a potential in the model of a part this hot below 10 mV: " + names + `. Here it stays at that. In ngspice it goes on, and once it is below 0 V a run in time can stop with "Timestep too small".`;
				checks.push(same("CMOS at 273 °C", heated("cmos", at(273)), "none"), same("At 274 °C", heated("cmos", at(274)), hot("Q1, Q2, Q3 and 3 more")));
				const alone = heated("cmos", (document) => {
					for (const part of document.parts)
						if (part.id === "Q5") Object.assign(part.values, { temperature: "own", own_temperature: 300 });
				});
				checks.push(same("Its Q5 alone at 300 °C", alone, hot("Q5")));
				checks.push(same("The LM7805 at 355 °C", heated("regulator", at(355)), "none"), same("At 356 °C", heated("regulator", at(356)), hot("U1 and U2")));
				const warmed = (to) => (document) => document.sweep = { inner: { value: "temperature", from: 27, to: to, points: 11, scale: "linear" }, outer: null };
				checks.push(same("CMOS, the temperature from 27 °C to 127 °C", heated("cmos", warmed(127)), "none"), same("To 327 °C", heated("cmos", warmed(327)), hot("Q1, Q2, Q3 and 3 more")));
				// What .dc has no way to step, and what it has no way to step like that.
				told("sweep", "ngspice", (document) => {
					document.sweep.inner.scale = "decade";
					document.sweep.inner.from = 0.1;
					document.sweep.inner.points = 7;
				});
				const curves = circuit.example("diodes");
				curves.sweep = Object.assign(structuredClone(circuit.example("sweep").sweep), { trace: "D1" });
				checks.push(says("An I–V curve", netlist.write(curves, {}).notes.join('\n'), "(I-V curve) are left out"));

				const none = netlist.write(circuit.empty(), {});
				checks.push(says("An empty circuit", none.problem, "There is nothing to write"), same("Its text", none.text, ''));
				const broken = joined([["spice_netlist", { netlist: ".subckt A 1 2\nJ1 1 2 0 JX\n.ends" }, ['A', "ground"]], ["resistor", {}, ['A', "ground"]]]);
				const refused = netlist.write(broken, {});
				checks.push(says("A part whose text is not read", refused.problem, "X1's netlist cannot be read: "), same("Its text", refused.text, ''));
				return checks;
			}
		},
		{
			id: "netlists_offers", group: "Netlists", title: "What a text has to offer",
			about: "A file that a person brings: its subcircuits, those that others use last, its whole circuit, its models, what is left out, and why something cannot be read.",
			run: () => {
				const checks = [];
				const list = ({ offers }) => {
					const labels = [];
					for (const { kind, label } of offers) labels.push(kind + ' ' + label);
					return labels.join("; ");
				};
				const file = `A power stage for a small loudspeaker, with everything it needs
* made by hand; no licence
.param vdd=12
.subckt DRIVER In Out VCC PARAMS: GAIN=10 ROUT=5
E1 X 0 In 0 {GAIN}
R1 X Out {ROUT}
R2 VCC 0 10k
.ends DRIVER
.subckt STAGE A B
X1 A B VCC DRIVER GAIN=3
V1 VCC 0 {vdd}
.ends
.model D1N D(IS=1e-14 RS=1)
.model QN NPN(BF=100)
.model NM NMOS(VTO=1 KP=1m)
.model GONE d_buffer(rise_delay=1n)
V1 IN 0 SIN(0 1 1k) AC 1
X2 IN OUT IN DRIVER
R1 OUT 0 1k
D1 OUT CLAMP D1N
C1 CLAMP 0 1u
.tran 1u 5m
.probe v(out)
.control
run
.endc
.end
`;
				const found = subcircuits.offers(file);
				checks.push(same("A file with everything", list(found), "subcircuit STAGE, 2 pins; circuit The whole circuit; subcircuit DRIVER, 3 pins, used by another; model D1N, the model of a diode; model QN, the model of an NPN transistor; model NM, the model of an N-channel MOSFET"));
				checks.push(same("Its problem", found.problem, null), same("Its nets", found.nets.join(' '), "IN OUT CLAMP"), same("What is left out", found.left_out.join(' '), ".control .tran .probe"), same("The circuit's name, from its title", found.offers[1].name, "A power stage for a small loudspeaker"));
				for (const offer of found.offers) {
					const { values, problem } = subcircuits.values(file, offer, ["OUT", "IN"]);
					if (problem) {
						checks.push(check(offer.label, false, problem, "a part"));
						continue;
					}
					const read = subcircuits.read(values);
					const wanted = { STAGE: "STAGE: A B, 4", "The whole circuit": "A_power_stage_for_a_small_loudspeaker: OUT IN, 7", DRIVER: "DRIVER: In Out VCC, 3", D1N: "D1N: A K, 1", QN: "QN: C B E, 1", NM: "NM: D G S, 1" }[offer.name] || "A_power_stage_for_a_small_loudspeaker: OUT IN, 7";
					checks.push(same(offer.label, read.name + ": " + read.names.join(' ') + ", " + read.parts, wanted));
					// What its maker says of it, and only what it needs of the file; a whole circuit has all of it, the analyses as comments.
					checks.push(same(offer.label + ", its text", [values.netlist.includes("no licence"), values.netlist.includes("GONE"), values.netlist.includes("\n* .tran")].join(' '), offer.kind === "circuit" ? "true true true" : "true false false"));
				}
				checks.push(same("A maker's file", list(subcircuits.offers(".subckt AMP 1 2 3\nR1 1 2 1k\nR2 2 3 1k\n.ends\n")), "subcircuit AMP, 3 pins"));
				checks.push(same("A file of models", list(subcircuits.offers("* models\n.model DX D(IS=1n)\n.model QP PNP\n.model SX VSWITCH(RON=1 ROFF=1meg VON=2 VOFF=1)\n")), "model DX, the model of a diode; model QP, the model of a PNP transistor"));
				checks.push(same("Nothing", list(subcircuits.offers(" \n")) + subcircuits.offers(" \n").problem, "null"));
				for (const [label, text, words] of [
					["No title", "R1 A B 1k\nR2 B 0 2k\n.end\n", "The first line of a circuit is its title in SPICE"],
					["Encrypted", "$CDNENCSTART\nabc\n$CDNENCFINISH\n", "This model is encrypted"],
					["ngspice's digital parts", "t\nA1 [in] [out] inv\n.model inv d_inverter(rise_delay=1n)\n.end", "This tool's own logic parts simulate logic."],
					["Another file", "t\n.include other.lib\nR1 a 0 1k\n.end", "Put the text of that file here in its place."],
					["A picture", "\0PNG", "This is no text file"]
				]) checks.push(says(label, subcircuits.offers(text).problem, words));
				const names = [];
				for (const [text, name] of [['', "a.cir"], ['', "A.LIB"], [".subckt A 1\n", "x.txt"], [" .MODEL x D", ''], ["{}", "a.json"], ["hello", "a.txt"]]) names.push(subcircuits.recognized(text, name));
				checks.push(same("Known by its name or by what it says", names.join(' '), "true true true true false false"));
				checks.push(says("A whole circuit without pins", subcircuits.values(file, found.offers[1], []).problem, "Say which nets are its pins."), says("A pin that is no net", subcircuits.values(file, found.offers[1], ["NOWHERE"]).problem, "NOWHERE"));
				// What is wrong with a whole circuit is said before anything of its pins, with the line that has it, wherever its .subckt goes.
				for (const [label, text, words] of [
					["A first line that is a part", "V1 IN 0 5\nR1 IN OUT 1k\nR2 OUT 0 1k\n.end", `The first line of a circuit is its title in SPICE, so "V1 IN 0 5" would be no part of it.`],
					["A line that cannot be read, behind a title", "a title\nV1 IN 0 5\nR1 IN 0\n.end", "Line 3: R1 needs two nodes and a value."],
					["Behind a comment", "* mine\nV1 IN 0 5\nR1 IN 0\n.end", "Line 3: R1 needs two nodes and a value."],
					["Behind an empty line", "\nV1 IN 0 5\nR1 IN 0\n.end", "Line 3: R1 needs two nodes and a value."],
					["Behind a line with a dot", ".param R=1k\nV1 IN 0 5\nR1 IN 0\n.end", "Line 3: R1 needs two nodes and a value."]
				]) {
					const circuit = subcircuits.offers(text).offers[0];
					checks.push(says(label, subcircuits.values(text, circuit, ["IN", "OUT"]).problem, words), says(label + ", without pins", subcircuits.values(text, circuit, []).problem, words));
				}
				checks.push(same("A title before models alone", list(subcircuits.offers("My models\n.model DX D(IS=1n)\n.end")), "model DX, the model of a diode"), same("Before subcircuits alone", list(subcircuits.offers("D models of a maker\n.subckt A 1 2\nR1 1 2 1k\n.ends")), "subcircuit A, 2 pins"));
				return checks;
			}
		},
		{
			id: "netlists_big", group: "Netlists", title: "A big file is read in the time that its length takes",
			about: "20,000 models, and a circuit of 20,000 parts. Reading either took the square of that, minutes for each of these; the limit is far from what it takes, so that a slow machine passes too.",
			run: () => {
				const checks = [];
				const models = ["* a big file"];
				const parts = ["a big circuit"];
				for (let index = 0; index < 20000; index++) {
					models.push(".model m" + index + " D(IS=1e-14)");
					parts.push('R' + index + " n" + index + " n" + (index + 1) + " 1k");
				}
				for (const [label, lines, count] of [["Models", models, 20000], ["Parts", parts, 1]]) {
					const started = performance.now();
					const found = subcircuits.offers(lines.join('\n') + "\n.end\n");
					const seconds = (performance.now() - started) / 1000;
					checks.push(same(label + ": what is offered", found.offers.length + ' ' + found.problem, count + " null"), { label: label + ": how long it takes", value: seconds, limit: 8, unit: "second", passed: seconds <= 8 });
				}
				return checks;
			}
		},
		{
			id: "netlists_sources", group: "Netlists", title: "A source's values in brackets, and what a note says of it",
			about: "A waveform's values stand in one pair of brackets, in none, or in one for each point, as PSpice's manual has PWL, with and without spaces and over several lines: the same waveform. A time with a plus counts from the one before, as in LTspice, and a note says so. The numbers in a note are rounded.",
			run: () => {
				const checks = [];
				const source = (words) => {
					const values = { netlist: ".subckt A IN GND\nV1 IN GND " + words + "\n.ends", subcircuit: '', parameters: '' };
					const read = subcircuits.read(values);
					if (read.problem) return { wave: read.problem, notes: '' };
					const [{ waveform }] = lookup("Spice").flatten(read.library, 'A', { id: 'X', nodes: ['1', '2'] }).elements;
					return { wave: JSON.stringify(waveform), notes: read.notes.join(' ') };
				};
				const straight = JSON.stringify({ shape: "straight", times: [0, 1e-3, 2e-3], values: [0, 5, 4] });
				for (const words of ["PWL(0 0 1m 5 2m 4)", "PWL 0 0 1m 5 2m 4", "PWL (0,0) (1m,5) (2m,4)", "PWL(0,0)(1m,5)(2m,4)", "PWL((0,0) (1m,5) (2m,4))", "PWL\n+ (0 0)\n+ (1m 5) (2m {2*(1+1)})"]) checks.push(same(words.replace(/\n/g, ' '), source(words).wave, straight));
				for (const words of ["PWL(0 0 +1m 5 +1m 4)", "PWL (0,0) (1m,5) (+1m,4)", "PWL(0 0 +{1m} 5\n++1m 4)"]) checks.push(same(words.replace(/\n/g, ' '), source(words).wave, straight), says(words.replace(/\n/g, ' ') + ", its note", source(words).notes, "counts from the one before it, as LTspice has it. ngspice counts it from 0 s."));
				checks.push(same("Only its first time has a plus, which is the same in both", JSON.stringify(source("PWL(+1m 5 2m 4)")), JSON.stringify(source("PWL(1m 5 2m 4)"))));
				checks.push(says("One number in a pair of brackets", source("PWL (0,0) (1m)").wave, "V1's PWL needs pairs of a time and a value."));
				checks.push(same("SIN with and without a space", source("SIN (0 1 1k)").wave, source("SIN(0 1 1k)").wave));
				checks.push(says("A pulse without a rise and a fall time", source("PULSE(0 5 0 0 0 1u 2u)").notes, "Here it is 1 ns."));
				checks.push(says("A DC value beside a waveform", source("1 SIN({0.1+0.2} 1 1k)").notes, "what its waveform is at 0 s, 300 mV, as a run does, not its DC value, 1 V."));
				return checks;
			}
		},
		{
			id: "netlists_probes", group: "Netlists", title: "What a probe reads, as ngspice writes it",
			about: "A current has a meter of its own, also where nothing else of its part is read: a base's, and one into a cable's far end. Power is what goes in at every end, a MOSFET's bulk with a net of its own among them. A circuit of logic alone has a netlist too, and its blocks take no power.",
			run: () => {
				const checks = [];
				const read = (label, document, fields, wanted) => {
					document.probes = [Object.assign({ id: "P1" }, fields)];
					const { text, vectors: [vector] } = netlist.write(document, {});
					checks.push(same(label, vector.text, wanted));
					for (const [name] of wanted.matchAll(/V\.[\w.]+/g))
						if (!text.includes('\n' + name + ' ')) checks.push(check(label + ": " + name, false, "not in the text", "a line of its own"));
				};
				read("The base of a transistor", circuit.example("transistors"), { kind: "current", part: "Q2", terminal: 1 }, "i(V.Q2.i2)");
				read("The far end of a cable", circuit.example("reflections"), { kind: "current", part: "TL3", terminal: 3 }, "i(V.TL3.i2)");
				read("The power of a cable, its shield on ground", circuit.example("reflections"), { kind: "power", part: "TL3" }, "(v(n6)*i(V.TL3.i)+v(n7)*i(V.TL3.i2))");
				read("A buffer's, its supply's with it", circuit.example("mixed_signal"), { kind: "power", part: "U2" }, "(v(n5)*i(V.U2.Y.i)+v(VCC)*i(V.U2.Y.i2))");
				const lifted = joined([["spice_netlist", { netlist: ".subckt LIFTED D G S B\nM1 D G S B NX\n.model NX NMOS(VTO=1)\n.ends" }, ['D', 'G', 'S', "ground"]], ["dc_voltage", { voltage: 5 }, ['D', "ground"]], ["dc_voltage", { voltage: 3 }, ['G', "ground"]], ["resistor", {}, ['S', "ground"]]]);
				read("A MOSFET's whose bulk is on ground and its source is not", lifted, { kind: "power", part: "X1" }, "v(S,n4)*i(V.X1.M1.S)+(-v(n5))*i(V.X1.M1.B.i)+(v(D,n4)*i(V.X1.M1.i)+v(G,n4)*i(V.X1.M1.i2)+v(n5,n4)*i(V.X1.M1.B.i))");
				read("A block's in a circuit of logic alone", circuit.example("adders"), { kind: "power", part: "X1" }, '0');
				return checks;
			}
		},
		{
			id: "netlists_blocks", group: "Netlists", title: "The part and the block that a netlist becomes",
			about: "Its pins and the block's ports, their names, sides and order; other values for its parameters; the currents into its pins; a text that cannot be read, which keeps its place; and all of it through a file.",
			run: () => {
				const checks = [];
				const text = ".subckt PAD In Out Gnd R=1k K=2\nR1 In mid {R}\nR2 mid Gnd {R*K}\nR3 mid Out {R}\n.ends\n.subckt OTHER A B\nR1 A B 1\n.ends";
				const project = circuit.empty();
				const block = subcircuits.make(project, "My pad", { netlist: text, subcircuit: '', parameters: '' });
				blocks.bind(project.blocks);
				const ports = [];
				for (const { type, name, values, rotation } of block.parts)
					if (type === "port") ports.push(name + ' ' + values.direction + ' ' + values.side + ' ' + values.slot + ' ' + rotation);
				checks.push(same("Its ports", ports.join("; "), "In both left 1 2; Out both left 2 2; Gnd both right 1 0"), same("Its name", block.name, "My pad"), same("What it says of itself", block.about, "The SPICE subcircuit PAD."), same("Its problem", blocks.problem ? String(blocks.problem(project, block) || null) : "null", "null"));
				project.parts.push(parts.create(blocks.type_of(block.id), 0, 0, project.parts));
				const [instance] = project.parts;
				checks.push(same("The block's pins", parts.pin_names(instance).join(' '), "In Out Gnd"));

				// Its own part on a sheet: 9 V on In, 0 V on Gnd, Out through 1 kΩ: (9 − v)/1k = v/2k + v/2k.
				const values = Object.assign({}, block.parts[0].values);
				const measured = (own) => {
					const document = joined([["spice_netlist", Object.assign({}, values, own), ["In", "Out", "ground"]], ["dc_voltage", { voltage: 9 }, ["In", "ground"]], ["resistor", { resistance: 1000 }, ["Out", "ground"]]]);
					const compiled = circuit.compile(document);
					const [error] = topology.check(compiled.netlist).errors;
					if (error) return { problem: error.message };
					const engine = new engine_class(compiled.netlist, document.settings.options);
					engine.operating_point();
					const volts = [];
					for (const node of compiled.part_nodes.get("X1")) volts.push(engine.voltage(node));
					return { reading: parts.reading(document.parts[0], { measure: (id) => engine.measure(id) }, compiled.part_elements.get("X1"), volts), volts: volts };
				};
				const near = (label, value, expected, unit) => ({ label: label, value: Math.abs(value - expected), limit: 1e-9 * Math.abs(expected) + 1e-12, unit: unit, passed: Math.abs(value - expected) <= 1e-9 * Math.abs(expected) + 1e-12 });
				const plain = measured({});
				checks.push(near("Out, of three resistors", plain.volts[1], 2.25, "volt"), near("Into In", plain.reading.terminals[0], 4.5e-3, "ampere"), near("Into Out", plain.reading.terminals[1], -2.25e-3, "ampere"), near("Into Gnd", plain.reading.terminals[2], -2.25e-3, "ampere"), near("The power it absorbs", plain.reading.power, 9 * 4.5e-3 - 2.25 * 2.25e-3, "watt"));
				// R1 = R3 = 500 Ω, R2 = 500 Ω: (9 − m)/500 = m/500 + m/1500, m = 27/7, Out = 2 m/3.
				checks.push(near("Out with R=500 K=1", measured({ parameters: "R=500 K=1" }).volts[1], 18 / 7, "volt"), near("The same, as a person may write it", measured({ parameters: "k = 1, r = 0.5k" }).volts[1], 18 / 7, "volt"));
				const read = subcircuits.read(values);
				checks.push(same("Its parameters", read.parameters.join(' ') + ": " + read.defaults, "r k: R=1k K=2"), same("What is told of it", subcircuits.told(values).lines.join('|'), "PAD: 3 parts. Pins In, Out, Gnd."), same("The other one in the text", subcircuits.read(Object.assign({}, values, { subcircuit: "other" })).names.join(' '), "A B"));
				for (const [label, own, words] of [
					["A parameter that it does not have", { parameters: "Z=3" }, "PAD has no parameter z"],
					["A parameter without a value", { parameters: 'R' }, "is not a parameter written as name = value"],
					["A subcircuit that is not there", { subcircuit: "NONE" }, "There is no subcircuit NONE in the text."],
					["A text without one", { netlist: "R1 A B 1k" }, "is a part outside a .subckt"],
					["No text", { netlist: '' }, "There is no .subckt in the text"],
					["A part that is not read", { netlist: ".subckt A 1 2 3\nR1 1 2 1k\nJ1 1 2 3 JX\n.ends" }, "Line 3: J1: a part that starts with J is not read here."]
				]) checks.push(says(label, subcircuits.read(Object.assign({}, values, own)).problem, words), says(label + ", as the circuit says it", measured(own).problem, words));

				// A text that cannot be read keeps its place, its words and, with a .subckt line that can be read, its pins.
				const broken = joined([["spice_netlist", { netlist: ".subckt A 1 2\nJ1 1 2 0 JX\n.ends" }, ['P', "ground"]]]);
				const opened = circuit.read(JSON.parse(JSON.stringify(broken))).document;
				checks.push(same("Its pins", parts.pin_names(opened.parts[0]).join(' '), "1 2"), same("Its text", opened.parts[0].values.netlist, ".subckt A 1 2\nJ1 1 2 0 JX\n.ends"));

				// Through a file and back.
				const kept_of = ({ parts: list, blocks: [{ name, about, parts: inner, wires }] }) => JSON.stringify([list, name, about, inner, wires]);
				const { document: again, notes } = circuit.read(JSON.parse(JSON.stringify(project)));
				checks.push(check("Opened again it is the same", kept_of(again) === kept_of(project), kept_of(again) === kept_of(project) ? "the same" : kept_of(again), "the same"), same("What opening it says", (notes || []).join(' '), ''));
				// More pins than a block can have.
				const many = [];
				for (let pin = 1; pin <= 101; pin++) many.push('P' + pin);
				checks.push(says("101 pins", subcircuits.read({ netlist: ".subckt WIDE " + many.join(' ') + "\nR1 P1 P2 1k\n.ends" }).problem, "WIDE has 101 pins, and 100 is the most."));
				return checks;
			}
		},
		{
			id: "netlists_example", group: "Netlists", title: "The amplifier that is a netlist does what its words say",
			about: "One block of a SPICE netlist twice, the second with BIAS=0 of its own: each one's gain at 1 kHz is 1 + RF/RG but for what its own finite gain takes, and its harmonics, all as the description and the notes say.",
			run: () => {
				const checks = [];
				const units = lookup("Units");
				const kind = analyses.of({ analysis: "spectrum" });
				const texts = [];
				for (const { id, about } of circuit.examples)
					if (id === "spice_amplifier") texts.push(about);
				const notes = [];
				for (const { text } of circuit.example("spice_amplifier").notes) notes.push(text.replaceAll('\n', ' '));
				texts.push(notes.join(' '));
				// What a probe reads after the circuit is changed, opened as a file is.
				const measured = (change = null) => {
					const { document } = circuit.read(JSON.parse(JSON.stringify(circuit.example("spice_amplifier"))));
					if (change) change(document);
					const { view, steps: [{ result }] } = work.finish(lookup, analyses.work(document, circuit.compile(document), document.sweep));
					return (trace, key) => kind.measure(view, result, trace, key);
				};
				// A number that the words have, as far as they give it, in the description and in the notes or in one of them.
				const said = (label, value, unit, digits, most = 2) => {
					const words = units.format(value, unit, digits).replaceAll('\u00a0', ' ').replaceAll('\u202f', ' ');
					let count = 0;
					for (const text of texts)
						if (text.includes(words)) count++;
					checks.push(check(label + ": " + words, count >= most, count + " of the two texts say it", most + " or more"));
				};
				const drawn = measured();
				said("P1", drawn(0, "fundamental"), "volt", 2, 1);
				said("P2", drawn(1, "fundamental"), "volt", 2, 1);
				said("P3", drawn(2, "fundamental"), "volt", 2, 1);
				said("Harmonics at P3", drawn(2, "distortion"), "percent", 2);
				checks.push(check("Harmonics at P2, 0.004 %", drawn(1, "distortion").toFixed(3) === "0.004" && texts[0].includes("0.004 %") && texts[1].includes("0.004 %"), drawn(1, "distortion"), 0.004));
				const gain = (read, trace) => read(trace, "fundamental") / read(0, "fundamental");
				const higher = measured((document) => {
					for (const part of document.parts)
						if (part.id === "X1") part.overrides = { "X1.parameters": "RF=22k" };
				});
				for (const [label, value, expected] of [["1 + RF/RG with 10 kΩ and 1 kΩ", gain(drawn, 1), 11], ["with 22 kΩ", gain(higher, 1), 23]]) checks.push(check(label, Math.abs(value / expected - 1) < 0.01 && texts[1].includes(String(expected)), value, expected + " within 1 %"));
				return checks;
			}
		},
		{
			id: "netlists_tables", group: "Netlists", title: "What a block does, as tables and flip-flops",
			about: "The behavior of every chip and module, as the truth tables, flip-flops, latches and memories that its netlist has, beside the behavior itself: the same outputs after each of 400 changes of a pin at random.",
			run: () => {
				const [behavior, machine_class, tables] = [lookup("Behavior"), lookup("BehaviorMachine"), lookup("BehaviorTables")];
				const behavior_blocks = lookup("BehaviorBlocks");
				const checks = [];
				let state = 7;
				const next = () => {
					state = state * 16807 % 2147483647;
					return state / 2147483647;
				};
				const seen = new Set();
				let [refused, compared] = [0, 0];
				const look = (label, text, pins, contents, drawn) => {
					const key = text + JSON.stringify(contents);
					if (seen.has(key)) return;
					seen.add(key);
					const { program } = behavior.read(text, pins);
					const machine = new machine_class(program);
					machine.start(contents);
					const words = [];
					for (const memory of program.memories.keys()) words.push({ values: machine.memory(memory).values.slice(), unknowns: machine.memory(memory).unknowns.slice() });
					const form = tables.read(program, words);
					if (form.problem) {
						// Its netlist has the circuit that is drawn in it.
						refused++;
						if (!drawn) checks.push(check(label, false, form.problem, "tables"));
						return;
					}
					const differs = runs_like(program, machine, contents, form, next);
					compared += differs.compared;
					if (differs.found) checks.push(check(label, false, differs.found, "the same"));
				};
				// With what the examples have in their memories, and every block of the library.
				for (const { id } of circuit.examples) {
					const { netlist: { logic } } = circuit.compile(circuit.example(id));
					for (const part of logic ? logic.parts : [])
						if (part.kind === "behavior") look(id + ", " + part.id, part.text, part.pins, part.contents || null, false);
				}
				for (const type of blocks.library_types())
					for (const block of blocks.library_blocks(type))
						if (block.behavior) look(block.name, block.behavior, behavior_blocks.pins(blocks.pins(block)), null, levels.is_drawn({ blocks: blocks.library_blocks(type) }, block));
				checks.push(same("Texts whose tables differ from them", checks.length, 0), check("Texts compared", seen.size - refused >= 55, seen.size - refused, "55 or more"), check("Texts that are too much for a table, whose blocks have a circuit", refused <= 1, refused, "1 or none"), check("Known outputs compared", compared > 20000, compared, "above 20000"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests, circuits: circuits, texts: texts, stored_file: stored_file, prepare: prepare, read_vectors: read_vectors, print: print, kept: kept, points: points };
