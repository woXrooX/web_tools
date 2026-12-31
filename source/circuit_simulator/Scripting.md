# Scripts

A script builds circuits, runs them, measures what comes out, and checks it against what it should be. It is plain JavaScript, and it has the same parts and the same solver as the page, so its numbers are the page's numbers.

It runs in two places:

- In the page: Menu, Script. Every example here has a button that puts it there.
- In Node 18 or newer, without a browser: `node node.js script.js`, in the folder `source/circuit_simulator`.

Three names are there beside JavaScript's own: `Lab` is a circuit, `check` compares numbers, and `show` hands something out to look at. `console.log` writes text.

A script runs from its first line to its last and is over then; `return` ends it before. There is nothing to wait for: `run.advance("1m")` returns when the circuit has got there. What a script leaves for later, with a timer or a promise, does not happen in the page.

## A first script

After one time constant, R times C, a capacitor has 63.2 % of the voltage it is charged to.

```js
const lab = new Lab("Charging a capacitor");
lab.add("pulse_voltage", "V1", ["IN", "0"], { low: 0, high: 5, delay: 0, width: 1, period: 2 });
lab.add("resistor", "R1", ["IN", "OUT"], { resistance: "1k" });
lab.add("capacitor", "C1", ["OUT", "0"], { capacitance: "1u" });

const run = lab.start({ watch: "OUT" });
run.advance("1m");
console.log("OUT has " + run.text("OUT"));
check.near("OUT after 1 ms", run.value("OUT"), 5 * (1 - Math.exp(-1)), "0.1 %", "V");
show(run.curve("OUT"));
```

## Building a circuit

`lab.add(type, id, nets, values, how)` adds one part.

- `type`: what it is, as `"resistor"`, `"led_red"`, `"2n3904"` or `"74LS00"`. `Lab.types()` lists them all. `Lab.describe("2n3904")` says what one is: its pins, in order, and its values with their units and ranges.
- `id`: what it is called, as `"R1"`. `null` takes the next free name.
- `nets`: which net each pin is on. Pins on nets of one name are connected; there are no wires to draw. A list has the nets in the pins' order, `["IN", "OUT"]`; an object names the pins, `{ base: "B", collector: "C" }`, and leaves the others open. The net `"0"`, also called GND, is ground, and every circuit needs it.
- `values`: a number in SI units, `4700`, or a text as engineers write it, `"4.7k"`, `"4k7"`, `"100n"`. What is left out keeps its usual value.
- `how`, rarely needed: `level`, `contents`, `series` and `name` as below, and a place to be drawn at.

```js
const lab = new Lab("Transistor as a switch");
lab.add("dc_voltage", "V1", ["VCC", "0"], { voltage: 5 });
lab.add("dc_voltage", "V2", ["IN", "0"], { voltage: 5 });
lab.add("resistor", "R1", ["VCC", "C"], { resistance: 1000 });
lab.add("resistor", "R2", ["IN", "B"], { resistance: "10k" });
lab.add("2n3904", "Q1", { collector: "C", base: "B", emitter: "0" });

const rest = lab.operating_point();
check.below("the collector, switched on", rest.value("C"), 0.2, "V");
check.near("the base", rest.value("B"), 0.7, "5 %", "V");
check.near("the current through R1", rest.value("I(R1)"), (5 - rest.value("C")) / 1000, "0.01 %", "A");
```

What else a circuit can do:

| Call | What it does |
| --- | --- |
| `lab.set("R1", { resistance: "2.2k" })` | Gives a part other values. `"X1.R1"` is R1 inside the block X1, and then only there. A switch is a value too: `{ closed: true }`. Where a value gives a part other pins, as a gate's `inputs`, its wires stay with them, and it is an error where there is no room. |
| `lab.remove("R1")` | Takes a part out. |
| `lab.settings({ temperature: 85 })` | The circuit's `temperature` in °C, `heat`, `"warm"` or `"cold"` where its transistors, rectifiers, regulators and motor drivers warm up from their own power, and `"off"` where they do not, `corner`, the process corner of its SKY130 transistors, `"tt"`, `"ff"`, `"ss"`, `"sf"` or `"fs"`, `rate`, how much of its time passes in a second of the page, `method`, `"trapezoidal"` or `"gear"`, `rest` and `bypass`, `true` to leave quiet parts of a large circuit at rest or to use SPICE's bypass, a breadboard's `parasitics`, and SPICE's `reltol`, `vntol`, `abstol`, `chgtol`, `gmin` and `trtol`. |
| `lab.probe("OUT")` | Puts a probe there, for the scope of the page. `start` and the analyses read the probes when they are given no names. |
| `lab.level("X1", "behavior")` | How a block is simulated: `"drawn"`, `"switch"`, `"gate"` or `"behavior"`. |
| `lab.fill("X1", { M: [1, 2, 3] })` | What a memory in a block holds when the power comes on. `add` takes the same as `contents`. |
| `lab.problems()` | What is wrong with it, or worth knowing: `{ errors, warnings, notices }`, each a list of sentences. A circuit with an error does not run, nor does one with a part or a block that is wired only in part. On the page the rest runs without that, but nobody watches a script. One that nothing is wired to is left out, as on the page. A block that lacks only its supply or its ground runs as it stands, with a warning. |
| `lab.parts()`, `lab.nets()` | Its parts, `[{ id, type, values }]`, and the names of its nets. |
| `lab.copy()` | Another one like it. |
| `lab.save()`, `Lab.read(text)` | The file that the page saves and opens, as text, and a circuit from one. What the reading repaired is in `lab.notes`. |
| `lab.netlist()` | The circuit as a netlist for ngspice, as text. |
| `Lab.example("astable")`, `Lab.examples()` | One of the page's example circuits, and a list of them. |
| `Lab.number("4k7", "Ω")`, `Lab.text(4700, "Ω")` | A number from a text, and a text from a number: 4700, and 4.7 kΩ. |
| `Lab.nearest("13.7k", "E24")` | The nearest value that parts are sold with, from `"E6"`, `"E12"`, `"E24"`, `"E48"`, `"E96"` or `"E192"`: 13000. |

### A block of your own

`lab.define(name, ports)` makes a block and returns its sheet, which has `add`, `set` and the rest like the circuit. Its nets are its own; those named like a port are that pin of the block. A direction is `"input"`, `"output"`, `"both"`, `"power"` or `"ground"`; at a pin with one of the last two the block warns where it has no supply, or no ground.

```js
const lab = new Lab("Two stages");
const stage = lab.define("Stage", { IN: "input", OUT: "output", GND: "ground" });
stage.add("resistor", "R1", ["IN", "OUT"], { resistance: "10k" });
stage.add("capacitor", "C1", ["OUT", "GND"], { capacitance: "10n" });

lab.add("sine_voltage", "V1", ["A", "0"], { amplitude: 1, frequency: 1000 });
lab.add("Stage", "X1", ["A", "B", "0"]);
lab.add("Stage", "X2", ["B", "C", "0"]);

// At 1 / (2πRC) one stage alone leaves 0.707, so two would leave a half. But the second one loads the first, and a third is left.
const corner = 1 / (2 * Math.PI * 10e3 * 10e-9);
const response = lab.response({ input: "V1", from: 10, to: "100k" }, { read: "C", at: corner });
check.near("a third", response.measure("magnitude_at", "C", { at: corner }), 20 * Math.log10(1 / 3), 0.001, "dB");
```

### Drawing it yourself

What a script adds has a place on the sheet where it touches nothing, and its nets are labels at its pins. For a drawing of your own, give each part its place, in grid squares, and join the pins with wires.

```js
const lab = new Lab("LED");
lab.add("dc_voltage", "V1", [], { voltage: 5 }, { at: [0, 0], rotation: 1 });
lab.add("resistor", "R1", [], { resistance: 150 }, { at: [4, -2] });
lab.add("led_red", "D1", [], {}, { at: [12, 0], rotation: 1 });
lab.add("ground", null, [], {}, { at: [0, 6] });
lab.wire(lab.pin_at("V1", "+"), [0, -2], lab.pin_at("R1", 1));
lab.wire(lab.pin_at("R1", 2), [12, -2], lab.pin_at("D1", "anode"));
lab.wire(lab.pin_at("D1", "cathode"), [12, 6], [0, 6]);
lab.wire(lab.pin_at("V1", "-"), [0, 6]);
lab.note("150 Ω from 5 V", [2, 8]);

check.near("the LED's current", lab.operating_point().value("I(D1)"), 20e-3, "10 %", "A");
show(lab);
```

`rotation` is in quarter turns clockwise, and `flip: true` mirrors a part. `name` is a net label's, a power symbol's or a port's, and `series` the E series that a value is picked from in the page.

## What a signal is called

| Name | What it reads |
| --- | --- |
| `"OUT"` | The voltage of the net OUT from ground. On a net of logic: its value. |
| `"Q1.base"`, `"R1.2"` | The same at a pin of a part, by the pin's name or its place. |
| `"X1.OUT"` | A net inside the block X1, or a pin of it. |
| `"Q[3..0]"` | Four nets of logic, Q3 to Q0, as one number. |
| `"V(A, B)"` | A voltage from one net to another: A's less B's. |
| `"I(R1)"`, `"I(Q1, collector)"` | The current into a part at its first pin, or at another. |
| `"P(R1)"` | The power that a part takes up. |
| `"speed(M1)"` | A motor's speed in rpm; also `torque(M1)`, `angle(M1)` and, of a stepper, `asked_angle(M1)`. |
| `"temperature(Q1)"` | How hot a part's chip is, in °C, where the setting `heat` has it warm up from its own power. |
| `"P1"` | What the probe P1 of the circuit reads. |

## Running it

`lab.start({ watch, step })` starts the circuit from its operating point, at 0 s, and `lab.operating_point()` is the same for who only wants to read it at rest. `watch` names the signals whose curves are kept, one or a list. `step` is the longest time step. The solver takes shorter ones by itself where the circuit needs them. Without it the longest is the page's, 1/240 of the circuit's `rate`: 4 µs, unless you set it. A slow circuit, as a motor, is done sooner with a longer one.

Where parts warm up from their own power (the setting `heat`), both begin with them as it says: `"warm"`, as warm as they get in the end, or `"cold"`, at the circuit's temperature, which is also how they begin where one of them has no temperature at which it stays. A sweep, a response and noise have them warm with either.

What runs is a copy: what you do to it is not in `lab`, and what you do to `lab` is not in it.

```js
const lab = new Lab("A motor starts and stops");
lab.add("dc_voltage", "V1", ["VCC", "0"], { voltage: 6 });
lab.add("switch", "S1", ["VCC", "M"], { closed: false });
lab.add("dc_motor", "M1", ["M", "0"]);
lab.add("1n4001", "D1", { anode: "0", cathode: "M" });

const run = lab.start({ watch: ["speed(M1)", "I(M1)"], step: "100u" });
run.toggle("S1").advance("200m");
const current = run.curve("I(M1)");
check.near("at first only its winding of 8.3 Ω limits the current", current.maximum(), 6 / 8.3, "2 %", "A");
check.below("once it turns, it takes little", run.value("I(M1)"), "20m", "A");
check.near("its speed", run.value("speed(M1)"), 10000, "2 %", "rpm");

run.toggle("S1").advance(1);
check.below("a second after it was switched off", run.value("speed(M1)"), 2000, "rpm");
show(run.curve("speed(M1)"));
```

| Call | What it does |
| --- | --- |
| `run.advance("5m")`, `run.to(0.02)` | Goes on for so long, or to a time. |
| `run.clocks(8)` | Goes on for so many clocks, to where what the last one started has settled. |
| `run.time`, `run.count` | The circuit's time, in seconds, and how many clocks there have been. `run.times` has every time point so far. |
| `run.value("OUT")` | What a signal has now, in SI units. `NaN` for logic that is unknown. |
| `run.text("OUT")` | The same as the page writes it: `"4.98 V"`. |
| `run.bits("Q[3..0]")` | A value of logic, a letter for each bit, the highest first: 0, 1, X unknown, Z not driven. |
| `run.rows("Q1")` | What the page's panel shows of a part: `[{ label, value, unit, text }]`. |
| `run.reading("R1")` | The numbers behind those lines, by their names in the tool, as `{ voltage, current, power }`. |
| `run.set("V1", { voltage: 3 })` | Other values, from now on. |
| `run.toggle("S1")` | The other position of a switch, or the other value of an input of logic. |
| `run.curve("OUT")` | What a watched signal did so far. |
| `run.memory("X1.M")` | The words in a memory, from address 0 on, named by its block and its name there. |
| `run.warnings` | What was not as it should be, in sentences: a rating that was passed, a setup time that was not kept, two outputs against each other. `run.passed` has the ratings alone, `[{ part, value, time }]`. |

## Curves

A curve has its points, `curve.x` and `curve.y`, and between two of them it is a straight line. It is measured as the scope measures it.

| Call | What it gives |
| --- | --- |
| `curve.at("1m")` | Its value there. |
| `curve.minimum()`, `maximum()`, `peak_to_peak()`, `mean()`, `rms()` | In the curve's unit. |
| `curve.period()`, `frequency()`, `duty()` | Of what repeats, by its crossings of the middle; the duty cycle in percent. |
| `curve.rise()`, `fall()` | From 10 % to 90 % of its swing, and back, in seconds. |
| `curve.crossings(2.5, "rising")` | Where it goes through a level: `"rising"`, `"falling"` or, without a word, both. |
| `curve.delay(other)` | How much later than another curve it rises, from middle to middle. |
| `curve.highest()`, `lowest()` | The point, `{ x, y }`. |
| `curve.between("1m", "2m")` | That stretch as a curve of its own. |
| `curve.measure()` | All of the scope's measurements at once. |

A number that a curve does not have, as the frequency of a flat line, is `NaN`, and no check passes with it.

```js
const lab = new Lab("Rise time");
lab.add("pulse_voltage", "V1", ["IN", "0"], { low: 0, high: 5, delay: "100u", rise: "10n", fall: "10n", width: "1m", period: "2m" });
lab.add("resistor", "R1", ["IN", "OUT"], { resistance: "1k" });
lab.add("capacitor", "C1", ["OUT", "0"], { capacitance: "100n" });

const run = lab.start({ watch: ["IN", "OUT"], step: "1u" }).advance("1m");
const time_constant = 1e3 * 100e-9;
check.near("rise time, 2.2 RC", run.curve("OUT").rise(), Math.log(9) * time_constant, "0.5 %", "s");
check.near("delay, 0.69 RC", run.curve("OUT").delay(run.curve("IN")), Math.log(2) * time_constant, "0.5 %", "s");
```

A net of logic has changes in place of points: `signal.times` and `signal.values`. It has `at(time)`, a number, and `bits(time)`, its letters; `edges("rising", 0)`, the times at which bit 0 rises; `glitches("20n")`, its pulses shorter than that; and `period()`, `frequency()` and `duty()`.

```js
const lab = new Lab("Counter");
lab.add("dc_voltage", "V1", ["VCC", "0"], { voltage: 5 });
lab.add("pulse_voltage", "V2", ["CLK", "0"], { low: 0, high: 5, period: "1u", width: "490n", delay: "500n", rise: "10n", fall: "10n" });
lab.add("pulse_voltage", "V3", ["nRESET", "0"], { low: 0, high: 5, delay: "250n", rise: "10n", width: 1, period: 2 });
lab.add("74LS161A", "U1", { nCLR: "nRESET", nLOAD: "VCC", ENP: "VCC", ENT: "VCC", CLK: "CLK", QA: "Q0", QB: "Q1", QC: "Q2", QD: "Q3", VCC: "VCC", GND: "0" });

const run = lab.start({ watch: ["Q[3..0]", "Q3"] });
run.clocks(5);
check.equal("after five clocks", run.value("Q[3..0]"), 5);
run.clocks(28);
check.equal("after 33, two rounds of 16 and one more", run.value("Q[3..0]"), 1);
check.near("Q3 is the clock over 16", run.curve("Q3").frequency(), 1e6 / 16, "0.1 %", "Hz");
```

## Analyses

Each works on the whole circuit at once, as the Sweep view of the page does, and returns a result.

| Call | What it is |
| --- | --- |
| `lab.sweep({ value: "V1.voltage", from: 0, to: 5, points: 51 })` | A DC sweep: the circuit at rest for each value of a part, or for each `"temperature"`. |
| `lab.iv_curve({ part: "D1", from: 0, to: 5, resistance: 100 })` | A part of two pins alone, as a curve tracer has it: its current against its voltage, driven from the test voltages through a resistance. |
| `lab.response({ input: "V1", from: 10, to: "1M", points: 20 })` | A frequency response: how much of a small signal at the input arrives, in dB, and its phase. `points` in each decade; or `scale: "octave"`, or `"linear"` for all together. |
| `lab.noise({ from: 10, to: "100k" })` | The noise that the circuit's own parts make, for each √Hz. With `input: "V1"` and `refer: "input"`: as it would be at the input. |
| `lab.spectrum({ fundamental: "V1", periods: 10 })` | The sines that a waveform is made of, after `settle` seconds. `fundamental` is a source that repeats, or a frequency; also `harmonics`, `window` and `steps` in a period. |
| `lab.run({ to: "5m", steps: 1000 })` | A run in time as an analysis, to do it again for other values. |
| `lab.analysis()` | The one that the circuit was saved with in the page. |

A second object says the rest, the same for all of them:

- `read`: the signals to read, one or a list. Without it, the circuit's probes.
- `then`: another value that is stepped around it, `{ value: "C1.capacitance", list: ["10n", "100n"] }` or `{ value, from, to, points, scale: "log" }`; or `{ tolerances: true, runs: 100, seed: 1, spread: "uniform" }`, the parts off by their tolerances, by chance, and the thresholds of a chip's transistors as SkyWater's kit has them.
- `at`: a value of what runs across, or a list of them, that is solved exactly as well.

A result has:

| Call | What it gives |
| --- | --- |
| `result.curve("OUT", 0)` | What a signal did, as a curve; the second number is the step, from 0, where `then` made several. |
| `result.phase("OUT")` | The phase of a frequency response, in degrees. |
| `result.measure("high_cutoff", "OUT", { at, step })` | One number, by its name in the table below. |
| `result.numbers("high_cutoff", "OUT", at)` | The same of every step, as a list; `NaN` for one that could not be solved. |
| `result.steps` | The steps: `[{ value, name, problem }]`. |
| `result.signals` | What was read. |
| `result.csv()` | Every point, as the page exports it. |

| Analysis | Numbers |
| --- | --- |
| sweep, iv_curve | `first`, `last`, `high`, `low`, `high_at`, and `at` a value |
| response | `largest`, `largest_at`, `high_cutoff`, `low_cutoff`, `bandwidth`, `unity`, `unity_phase`, and `magnitude_at` and `phase_at` a frequency |
| noise | `total`, `input_total`, and `density_at` and `input_density_at` a frequency |
| spectrum | `distortion`, `fundamental`, `fundamental_phase`, `mean`, and `harmonic_at` and `share_at` the number of a harmonic |
| run | the scope's: `minimum`, `maximum`, `peak_to_peak`, `mean`, `rms`, `frequency`, `period`, `duty`, `rise`, `fall`; and `value_at` a time |

Where a filter cuts off, for three capacitors, and how far the tolerances of its parts move that:

```js
const lab = new Lab("Low-pass");
lab.add("sine_voltage", "V1", ["IN", "0"], { amplitude: 1, frequency: 1000 });
lab.add("resistor", "R1", ["IN", "OUT"], { resistance: "1k", tolerance: 5 });
lab.add("capacitor", "C1", ["OUT", "0"], { capacitance: "100n", tolerance: 10 });

const range = { input: "V1", from: 10, to: "1M", points: 50 };
const stepped = lab.response(range, { read: "OUT", then: { value: "C1.capacitance", list: ["10n", "100n", "1u"] } });
for (const [step, cutoff] of stepped.numbers("high_cutoff").entries())
	check.near(stepped.steps[step].name, cutoff, 1 / (2 * Math.PI * 1000 * stepped.steps[step].value), "0.02 %", "Hz");

const spread = lab.response(range, { read: "OUT", then: { tolerances: true, runs: 200, seed: 1, spread: "uniform" } }).numbers("high_cutoff");
check.above("the lowest of 200", Math.min(...spread), 1 / (2 * Math.PI * 1050 * 110e-9), "Hz");
check.below("the highest", Math.max(...spread), 1 / (2 * Math.PI * 950 * 90e-9), "Hz");
```

The noise of a resistor in a capacitor is √(kT/C), whatever the resistance: the larger it is, the louder, and the fewer frequencies come through.

```js
for (const resistance of ["1k", "100k"]) {
	const lab = new Lab("Thermal noise");
	lab.add("resistor", "R1", ["OUT", "0"], { resistance: resistance });
	lab.add("capacitor", "C1", ["OUT", "0"], { capacitance: "1n" });
	const noise = lab.noise({ from: 0.1, to: "10G" }, { read: "OUT" });
	check.near("with " + resistance, noise.measure("total"), Math.sqrt(1.380649e-23 * 300.15 / 1e-9), "0.1 %", "V");
}
```

A square wave has odd harmonics alone, each 4/π over its number:

```js
const lab = new Lab("Square wave");
lab.add("pulse_voltage", "V1", ["OUT", "0"], { low: -1, high: 1, delay: 0, rise: "10n", fall: "10n", width: "499.99u", period: "1m" });
lab.add("resistor", "R1", ["OUT", "0"], { resistance: "1k" });

const spectrum = lab.spectrum({ fundamental: "V1", harmonics: 7 }, { read: "OUT" });
for (const harmonic of [1, 3, 5, 7])
	check.near("harmonic " + harmonic, spectrum.measure("harmonic_at", "OUT", { at: harmonic }), 4 / Math.PI / harmonic, "0.1 %", "V");
check.below("harmonic 2", spectrum.measure("harmonic_at", "OUT", { at: 2 }), "100u", "V");
```

A silicon diode on a curve tracer, cold and warm: for the same current it needs about 2 mV less for each degree.

```js
const lab = new Lab("Diode");
lab.add("1n4148", "D1");
const curves = lab.iv_curve({ part: "D1", from: 0, to: 1, resistance: 100 }, { then: { value: "temperature", list: [0, 100] } });
const [cold] = curves.curve(null, 0).crossings("1m");
const [warm] = curves.curve(null, 1).crossings("1m");
console.log("For 1 mA: " + Lab.text(cold, "V") + " at 0 °C, " + Lab.text(warm, "V") + " at 100 °C");
check.near("the difference for each degree", (warm - cold) / 100, "-2m", "20 %", "V");
show(curves);
```

## Checks

Each writes a line that passed or failed, and returns which. A check that fails does not stop the script.

| Call | It passes when |
| --- | --- |
| `check.near(label, value, expected, tolerance, unit)` | the value is as expected within `"1 %"`, or within a number or a text of the unit, `0.01` or `"10m"` |
| `check.below(label, value, limit, unit)`, `check.above(…)` | it is below, or above, the limit |
| `check.equal(label, value, expected)` | the two are the same: numbers, texts, lists, plain objects |
| `check.that(label, truth)` | it is `true` |
| `check.refused(label, work, words)` | the function is refused, with an error that has these words in it |

`check.results` is the list of them, `check.count` how many passed, `check.passed` whether all did, and `check.report()` all of them as text.

## The circuit that is open

In the page, `Lab.current()` is a copy of the circuit that is open. `show(lab)` offers a circuit to open; nothing changes the open one by itself. `show` also draws: a result, or curves that run across the same, as many as you give it.

Which R2 makes the example "555 timer: an oscillator" run at 1 kHz? The formula of the datasheet leaves the chip's own delays out; the simulation has them.

```js
const lab = Lab.example("astable");
const frequency = (ohms) => lab.set("R2", { resistance: ohms }).start({ watch: "P1" }).advance("6m").curve("P1").frequency();

let [low, high] = [1e3, 100e3];
for (let turn = 0; turn < 12; turn++) {
	const middle = Math.sqrt(low * high);
	if (frequency(middle) > 1000) low = middle;
	else high = middle;
}
console.log("R2 = " + Lab.text(low, "Ω", 3) + ", by the formula " + Lab.text((1 / (Math.log(2) * 1000 * 100e-9) - 1000) / 2, "Ω", 3));
check.near("the frequency", frequency(low), 1000, "0.5 %", "Hz");
show(lab);
```

## In Node

`node node.js script.js` runs a script's file as the page does, and `node node.js script.js circuit.json` with a circuit that the page saved as the one that is open. The exit code is 1 when it stopped or a check failed, so it can guard a circuit in a repository.

In a program of your own, a file, `require` gives the same three names. (In `node -e` they are taken: the tool's classes are there by their own names.)

```js
const { Lab, check, show } = require("./node.js");

const lab = Lab.example("led").set("S1", { closed: true });
check.near("the LED's current", lab.operating_point().value("I(D1)"), 20e-3, "5 %", "A");
show(lab);
process.exitCode = check.passed ? 0 : 1;
```

## What to know

- A mistake stops the script with the reason and the line: a pin that a part has not got, a value out of its range, a signal that is not there. Nothing is guessed.
- In the page a script runs shut off from everything else: it cannot see the page, your other circuits or anything on the network, and Stop ends it. It is saved with the circuit, and it runs only when you press Run the script, or Ctrl and Enter (⌘ and Enter on a Mac) in its text.
- Two JavaScript engines can differ in the last digits of `Math.exp`, so the last digits of a circuit with diodes can differ, too. Give a check a tolerance.
- A curve's points are where the solver needed them, and between two of them it is a straight line. Where that is too coarse, give a shorter `step`.
