/*
	circuit_simulator: what the pins of a logic family are to a voltage (roadmap step 6.9), for blocks that run from a behavior
	(BehaviorBlocks.js): the levels an input reads, the current it takes, and what an output delivers. Without the DOM.
	Tests/families.js tests it.

	A card: { name, kind, source, supply, range, low, high, middle, slowest, open, capacitance, output_capacitance, input, output, rated,
	transition, load, ratings }, in SI units:
	- supply: the voltage its numbers are for; range: the least and the most its datasheets allow, outside of which its outputs are unknown.
	- low, high: V_IL and V_IH, guaranteed: up to the first an input reads 0, from the second on 1, and X between them. middle: the voltage
	  that the datasheets count delays from and to. slowest: the longest edge an input may have, 10 % to 90 %.
	- open: the voltage of an input that nothing is on, where it takes no current, or null. input: [[volts, amperes]], the current into
	  an input at other voltages. output: { high, low, short }, what an output delivers, as a program's drives have it (Behavior.js). Both
	  are for chips whose text gives no numbers of its own. guaranteed: true where that output's voltages are the ones it is sure to give, as there are no typical ones. rated: the most current for which its 1 and 0 are specified.
	- transition: how long an output's edge takes, 10 % to 90 %, into load, the capacitance that the delays are measured with. An output
	  whose resistance and capacitance alone make its edges longer has those.
	74HC has no card here: its numbers are in Models.logic, for three supplies, and its bridges are those of the gate-level parts (Bridges.js). What a text
	says of an output of that family holds at 4.5 V, as the datasheets have it, unless it stands under a line "at" with another supply.
	74HCT is 74HC but for its input stage, which reads TTL's levels, so its card has no output, rated and transition: those are 74HC's, whose
	resistances go with the supply. Its delays count to 1.3 V all the same, where 74HC's count to half the supply.
	Both have outputs of a stronger kind too, which their datasheets call bus drivers and a text names so (Behavior.js): for those the numbers are in Models.logic.bus_driver.

	An output of the others is two curves (LogicOutput in Bridges.js), what it delivers while it is high and while it is low, straight between the
	datasheet's points. High, the line goes from the short circuit's current at 0 V through the voltage under load to where no current
	is left, and above that nothing flows, since a TTL output does not pull down there. It goes with the supply, as V_OH does. Low, it goes
	on straight beyond the last point that is given. An edge passes from one curve to the other in a straight ramp, as long as
	gives the transition into the load, and it starts so much before the datasheet's delay is over that the output passes the
	middle right then.
*/
class Families {
	/////////////////////////// Static

	/////////// Variables

	// The family of a text without a line for it.
	static usual = "74HC";

	static cards = {
		"74HCT": {
			name: "74HCT",
			kind: "High-speed CMOS logic with TTL's input levels",
			source: `Philips Semiconductors, "HCMOS family characteristics" (March 1988, https://www.tel.uva.es/personales/tri/HCT_FAMILY_SPECIFICATIONS.pdf), to which each of its 74HCT datasheets refers: supply, input levels, slowest input edge (500 ns), delays that count from and to 1.3 V into 50 pF, ratings; 74HC/HCT161 datasheet (December 1990): typical input capacitance; its outputs are 74HC's, as the datasheets give both the same voltages and edges at 4.5 V, and as "HC/T User Guide" (25 November 1997), sections 3.3 and 8.1, and Texas Instruments, "SN54/74HCT CMOS Logic Family Applications and Restrictions", SCLA011 (May 1996), say of the two families`,
			supply: 5,
			range: [4.5, 5.5],
			low: 0.8,
			high: 2,
			middle: 1.3,
			slowest: 500e-9,
			open: null,
			capacitance: 3.5e-12,
			input: [],
			output: null,
			load: 50e-12,
			ratings: { supply_voltage: 7, reverse_supply: 0.5, output_current: 25e-3, supply_current: 50e-3 }
		},
		"74LS": {
			name: "74LS",
			kind: "Low-power Schottky TTL",
			source: "Texas Instruments, \"Designing With Logic\", SDYA009 (https://www.ti.com/lit/pdf/SDYA009): supply, input levels, slowest input edge (15 ns/V), voltage of an open input, capacitances, and the typical short-circuit current of an SN74LS00 (35 mA, its output resistance 100 Ω); SN74LS00 datasheet SDLS025: typical output voltages, largest input currents, ratings; National Semiconductor, \"Comparison of MM74HC to 74LS, 74S and 74ALS Logic\", AN-319, figure 9: the current into a low output above 0.5 V; Motorola, \"FAST and LS TTL Data\", 5th edition (1992): delays count from and to 1.3 V, edges take about 6 ns, which it gives for 50 pF and this card has for the 15 pF of the delays, as 100 Ω would need 12 ns into 50 pF",
			supply: 5,
			range: [4.75, 5.25],
			low: 0.8,
			high: 2,
			middle: 1.3,
			slowest: 15e-9 * 0.8 * 3.4,
			open: 1.1,
			capacitance: 3.5e-12,
			output_capacitance: 3.5e-12,
			input: [[0.4, -0.4e-3], [2.7, 20e-6], [7, 0.1e-3]],
			output: { high: [[3.4, 0.4e-3]], low: [[0.25, 4e-3], [0.35, 8e-3], [1, 36e-3], [2, 44e-3], [5, 51e-3]], short: 35e-3 },
			rated: { high: 0.4e-3, low: 8e-3 },
			transition: 6e-9,
			load: 15e-12,
			ratings: { supply_voltage: 7, reverse_supply: 0.5 }
		},
		"74F": {
			name: "74F",
			kind: "Fast Schottky TTL",
			source: "Texas Instruments, \"Designing With Logic\", SDYA009 (https://www.ti.com/lit/pdf/SDYA009): supply, input levels, slowest input edge (15 ns/V), voltage of an open input, capacitances, that of an output being a bus driver's, and the typical short-circuit current of an SN74F00 (85 mA, its output resistance 41 Ω); SN74F00 datasheet SDFS035A: typical output voltages, largest input currents, ratings; Motorola, \"FAST and LS TTL Data\", 5th edition (1992): delays count from and to 1.5 V into 50 pF, edges take about 2 ns",
			supply: 5,
			range: [4.5, 5.5],
			low: 0.8,
			high: 2,
			middle: 1.5,
			slowest: 15e-9 * 0.8 * 3.4,
			open: 1.4,
			capacitance: 5e-12,
			output_capacitance: 9e-12,
			input: [[0.5, -0.6e-3], [2.7, 20e-6], [7, 0.1e-3]],
			output: { high: [[3.4, 1e-3]], low: [[0.3, 20e-3]], short: 85e-3 },
			rated: { high: 1e-3, low: 20e-3 },
			transition: 2e-9,
			load: 50e-12,
			ratings: { supply_voltage: 7, reverse_supply: 0.5 }
		},
		"TTL levels": {
			name: "TTL levels",
			kind: "CMOS chips that read and give TTL's levels, as memories do",
			source: "Atmel, AT28C16 datasheet 0540B (October 1998): supply, levels, capacitances, ratings, and the output voltages that it guarantees, as it gives no typical ones; AT28C64B datasheet 0270L, whose test circuit counts delays at 1.5 V into 100 pF; its edges, which neither gives, are taken as 74LS's",
			supply: 5,
			range: [4.5, 5.5],
			low: 0.8,
			high: 2,
			middle: 1.5,
			slowest: 15e-9 * 0.8 * 3.4,
			open: null,
			capacitance: 4e-12,
			output_capacitance: 8e-12,
			input: [],
			output: { high: [[2.4, 0.4e-3]], low: [[0.4, 2.1e-3]], short: null },
			guaranteed: true,
			rated: { high: 0.4e-3, low: 2.1e-3 },
			transition: 6e-9,
			load: 100e-12,
			ratings: { supply_voltage: 6.25, reverse_supply: 0.6 }
		}
	};

	// What an output's bridge takes (output), by its card's name and its numbers.
	static #outputs = new Map();
	// Which family reads which other one's outputs (reads), by both names.
	static #understood = new Map();


	/////////// APIs

	static has(name) {
		return name === this.usual || Object.hasOwn(this.cards, name);
	}

	// The names there are, for a text that has another.
	static names() {
		return [this.usual].concat(Object.keys(this.cards));
	}

	// The least and the most supply a family is specified for, the usual one, and its absolute maximum ratings.
	static range(name) {
		return name === this.usual ? Models.logic.range : this.cards[name].range;
	}

	static supply(name) {
		return name === this.usual ? LogicParts.supply_voltage : this.cards[name].supply;
	}

	static ratings(name) {
		return name === this.usual ? Models.logic.ratings : this.cards[name].ratings;
	}

	// Where a family's numbers are from.
	static source(name) {
		return name === this.usual ? Models.logic.levels.source + "; " + Models.logic.ratings.source : this.cards[name].source;
	}

	/*
		Whether a family is CMOS. Its outputs are then 74HC's, which go with the supply, and a text can call them bus drivers; its datasheets give what a chip draws while nothing changes, which is next to nothing, and not
		what it draws at work; and a diode goes from each pin to the supply and from ground to it.
	*/
	static is_cmos(name) {
		return name === this.usual || this.cards[name].output === null;
	}

	// The one supply at which a family's outputs are known, or null for those that go with it.
	static only_supply(name) {
		return this.is_cmos(name) ? null : this.cards[name].supply;
	}

	// How long an edge of an output takes, 10 % to 90 %, into the capacitance its delays are measured with: "typical" or "maximum", where the datasheet has both.
	static transition(name, which) {
		return this.is_cmos(name) ? Models.logic.parts.nand.transition[which][1] : this.cards[name].transition;
	}

	// The most current for which an output's levels are specified, { high, low }: the last of each that the chip's text gives (drive), else the family's.
	static rated(name, drive) {
		const { output_high, output_low } = drive && drive.bus ? Models.logic.bus_driver : Models.logic.levels;
		const rated = this.is_cmos(name) ? { high: output_high.current[1], low: output_low.current[1] } : this.cards[name].rated;
		if (!drive) return rated;
		const { high, low } = drive;
		return { high: high.length ? high[0][1] : rated.high, low: low.length ? low[low.length - 1][1] : rated.low };
	}

	// The most current that an output may carry either way, by its family's absolute maximum ratings, or null where these have none. drive as above.
	static most(name, drive) {
		return (drive && drive.bus ? Models.logic.bus_driver : this.ratings(name)).output_current || null;
	}

	// The most current that a chip of a family may carry through its supply pin or its ground pin, by the same ratings, or null. bus: whether it has bus drivers.
	static most_through(name, bus) {
		return (bus ? Models.logic.bus_driver : this.ratings(name)).supply_current || null;
	}

	// Whether an input of a family surely takes the 0 and the 1 that an output of another one gives for what they are, with nothing else on their wire: by its levels, at the supply that is usual for the other.
	static reads(name, other) {
		const key = name + ' ' + other;
		if (!this.#understood.has(key)) {
			const { low, high } = this.unloaded(other);
			const { levels } = this.input(name, null);
			const supply = this.supply(other);
			this.#understood.set(key, Bridges.read(high, supply, levels) === Logic.high && Bridges.read(low, supply, levels) === Logic.low);
		}
		return this.#understood.get(key);
	}

	// The voltages of a family's output at its usual supply while nothing takes a current from it: { low, high }.
	static unloaded(name) {
		if (this.is_cmos(name)) return { low: 0, high: this.supply(name) };
		const { high, low } = this.output(name, null, "typical").curves;
		return { low: this.#rest(low), high: this.#rest(high) };
	}

	// What an input is to a node of a network of switches (Switches.js): its thresholds as parts of the supply's voltage, and what it weighs.
	static weight(name) {
		if (name !== this.usual) return { low: this.cards[name].low / this.cards[name].supply, high: this.cards[name].high / this.cards[name].supply, capacitance: this.cards[name].capacitance };
		const { points, levels } = Models.logic;
		return { low: levels.input_low[1] / points[1], high: levels.input_high[1] / points[1], capacitance: levels.input_capacitance };
	}

	// The resistance that an output drives such a node through: the mean of its two ways, near its levels at rest.
	static resistance(name, drive, which, supply) {
		const output = this.output(name, drive, which);
		if (output.points) return (Bridges.between(output.points, output.high, supply) + Bridges.between(output.points, output.low, supply)) / 2;
		const { high, low } = output.curves;
		return (this.#resistances(high)[0] + this.#resistances(low)[0]) / 2;
	}

	// What an input is to its bridge (LogicInput): { capacitance, levels, curve }. points: the current into it at some voltages, or null for the family's.
	static input(name, points) {
		if (name === this.usual) return { capacitance: Models.logic.levels.input_capacitance, levels: Bridges.levels, curve: null };
		const card = this.cards[name];
		return { capacitance: card.capacitance, levels: { points: [card.supply], range: card.range, low: [card.low], high: [card.high], middle: [card.middle], unsure: [card.slowest] }, curve: this.#input_curve(points || card.input, card.open) };
	}

	// What an output is to its bridge (LogicOutput). drive: { high, low, short, bus } as a program has them, or null for the family's; which: "typical" or "maximum", whose transition a CMOS output has.
	static output(name, drive, which) {
		const cmos = this.is_cmos(name);
		const usual = cmos ? Bridges.output(this.#card(drive), which, drive ? this.#scale(drive) : undefined) : null;
		if (name === this.usual) return usual;
		const key = JSON.stringify([name, drive, cmos ? which : null]);
		if (!this.#outputs.has(key)) this.#outputs.set(key, cmos ? this.#shared(this.cards[name], usual) : this.#made(this.cards[name], drive));
		return this.#outputs.get(key);
	}

	/*
		How an output's edge into a capacitance goes, when the ramp from one curve to the other takes some time: { passes, transition }, when it passes a
		voltage and how long it takes from 10 % to 90 %. curves: { high, low }; rising: which way.
	*/
	static edge(curves, capacitance, ramp, middle, rising) {
		const rest = { high: this.#rest(curves.high), low: this.#rest(curves.low) };
		const [from, to] = rising ? [rest.low, rest.high] : [rest.high, rest.low];
		const swing = to - from;
		const marks = [middle, from + 0.1 * swing, from + 0.9 * swing];
		const times = [null, null, null];
		let voltage = from;
		let time = 0;
		// Small beside the ramp and beside the time constant there is at the steepest part of the curves.
		const step = Math.max(ramp, 1e-12) / 200 + capacitance * Math.min(...this.#resistances(curves.high), ...this.#resistances(curves.low)) / 200;
		for (let count = 0; count < 1e5 && times.includes(null); count++) {
			const part = Math.min(1, (time + step / 2) / Math.max(ramp, 1e-15));
			const up = rising ? part : 1 - part;
			// The middle of the step, by a half step first.
			const flows = (at) => up * Bridges.along(curves.high, at).current + (1 - up) * Bridges.along(curves.low, at).current;
			const next = voltage + step * flows(voltage + step / 2 * flows(voltage) / capacitance) / capacitance;
			for (const [index, mark] of marks.entries())
				if (times[index] === null && (rising ? next >= mark : next <= mark)) times[index] = time + step * (mark - voltage) / (next - voltage);
			voltage = next;
			time += step;
		}
		return { passes: times[0], transition: times[2] - times[1] };
	}


	/////////// Helpers

	/*
		An output of 74HC (usual, as Bridges.output gives it) as that of another family's card: what it is at each of that one's supplies, as LogicOutput has it between the
		datasheet's, and the time until it passes the voltage that the card's delays count to.
	*/
	static #shared({ range, supply, middle, load }, usual) {
		const points = [range[0], supply, range[1]];
		const output = { points: points, high: [], low: [], rise: [], fall: [], leads: { points: points, rise: [], fall: [] } };
		for (const [way, side] of [["high", "rise"], ["low", "fall"]]) {
			const conductances = [];
			for (const resistance of usual[way]) conductances.push(1 / resistance);
			for (const volts of points) {
				const resistance = 1 / Bridges.between(usual.points, conductances, volts);
				const ramp = Logic.at(usual.points, usual[side], volts);
				output[way].push(resistance);
				output[side].push(ramp);
				output.leads[side].push(Bridges.passes(side === "rise" ? middle / volts : 1 - middle / volts, ramp, resistance * load));
			}
		}
		return output;
	}

	// The card of 74HC (Bridges.output) whose output one of CMOS is: a bus driver's, or that of any gate.
	static #card(drive) {
		return drive && drive.bus ? "bus_driver" : "nand";
	}

	// How many times the 74HC family's resistances those of an output are whose voltages the text gives (drive), at the supply that they are for, or 4.5 V.
	static #scale(drive) {
		const { high, low, supply } = drive;
		const at = supply === null ? 4.5 : supply;
		const usual = Bridges.output(this.#card(drive), "typical");
		return {
			high: high.length ? (at - high[0][0]) / high[0][1] / Bridges.between(usual.points, usual.high, at) : 1,
			low: low.length ? low[0][0] / low[0][1] / Bridges.between(usual.points, usual.low, at) : 1
		};
	}

	// The currents into an input as a curve (Bridges.along), or null for one that takes none. open: the voltage at which it takes none.
	static #input_curve(points, open) {
		if (points.length < 2) return null;
		const curve = { volts: [], currents: [] };
		for (const [volts, amperes] of points) {
			// Between a current out of it and one into it.
			if (open !== null && amperes > 0 && curve.volts.length && curve.currents[curve.currents.length - 1] < 0 && curve.volts[curve.volts.length - 1] < open && volts > open) {
				curve.volts.push(open);
				curve.currents.push(0);
			}
			curve.volts.push(volts);
			curve.currents.push(amperes);
		}
		return curve;
	}

	/*
		An output's bridge from the numbers of its drive (see the header): { curves, waves, capacitance, leads, supply, middle, weakest }: the last, in siemens, what
		it drives an unknown value with.
	*/
	static #made(card, drive) {
		// What the chip's text leaves out is the family's.
		const given = drive || card.output;
		const high = given.high.length ? given.high : card.output.high;
		const low = given.low.length ? given.low : card.output.low;
		const short = given.short === null ? card.output.short : given.short;
		const [volts, amperes] = high[high.length - 1];
		// Where nothing says what a short circuit carries, the resistance is that of the low output.
		const resistance = short > amperes ? volts / (short - amperes) : low[0][0] / low[0][1];
		const none = volts + amperes * resistance;
		const curves = { high: { volts: [0, none, none + 1], currents: [none / resistance, 0, 0] }, low: { volts: [], currents: [] } };
		// One point alone is on a line through 0.
		for (const [at, current] of low.length < 2 ? [[0, 0]].concat(low) : low) {
			curves.low.volts.push(at);
			curves.low.currents.push(-current);
		}
		const waves = {};
		const leads = { points: [card.supply] };
		for (const side of ["rise", "fall"]) {
			let [least, most] = [0, 4 * card.transition];
			for (let turn = 0; turn < 30; turn++) {
				const ramp = (least + most) / 2;
				if (this.edge(curves, card.load + card.output_capacitance, ramp, card.middle, side === "rise").transition < card.transition) least = ramp;
				else most = ramp;
			}
			// No output turns over at once.
			least = Math.max(least, card.transition / 10);
			waves[side] = side === "rise" ? { times: [0, least], high: [0, 1], low: [1, 0] } : { times: [0, least], high: [1, 0], low: [0, 1] };
			leads[side] = [this.edge(curves, card.load + card.output_capacitance, least, card.middle, side === "rise").passes];
		}
		return { curves: curves, waves: waves, capacitance: card.output_capacitance, leads: leads, supply: card.supply, middle: card.middle, weakest: 1 / resistance };
	}

	// The voltage at which a curve's current is 0.
	static #rest({ volts, currents }) {
		for (let index = 0; index < volts.length; index++)
			if (currents[index] === 0) return volts[index];
		const slope = (currents[1] - currents[0]) / (volts[1] - volts[0]);
		return volts[0] - currents[0] / slope;
	}

	// The resistance of each of a curve's pieces, but of one without current.
	static #resistances({ volts, currents }) {
		const list = [];
		for (let index = 1; index < volts.length; index++)
			if (currents[index] !== currents[index - 1]) list.push(Math.abs((volts[index] - volts[index - 1]) / (currents[index] - currents[index - 1])));
		return list;
	}
}
