/*
	circuit_simulator: buses, nets of several bits (roadmap step 6.3), without the DOM. Tests/logic.js tests it.

	A wire is a bus when it touches a pin of several bits: it is drawn thicker, and needs no tool of its own. How wide each
	pin is, its part says: a type's widths (Parts.js), a net label, a port and a block's pin by their name, any other pin is
	one bit wide. A pin that takes any width (0) has the one of its net, and so has a net label with a plain name.

	Names. A bus is named as D[7..0], KiCad's way (KiCad, Schematic Editor manual, "Buses": https://docs.kicad.org/9.0/en/eeschema/eeschema.html):
	its bits are the nets D7, D6 and so on to D0, and a net label D3 anywhere on the sheet is on the bit of that name, with
	no wire between them. The first number is the most significant bit, as in VHDL's "D : std_logic_vector(7 downto 0)", so
	D[0..7] has D0 on top. A splitter part joins bits by their places instead (joins below).

	join works on the connections of a schematic (Circuit.connections), a union-find over points and names: each bit of a net
	that is wider than one has a key of its own there, "bit:", its net's root and its number from 0, the least significant;
	of a net one bit wide, the net itself is the bit. So two single nets that a bus joins are one net, for the analog
	engine too.

	A net where two pins want different widths is a mistake (problems), and nothing on it is simulated as a bus. A name
	such as D[7..0] on a wire between ordinary parts, whose pins are one bit wide, stays the plain name it always was.
*/
class Buses {
	/////////////////////////// Static

	/////////// Variables

	// The widest bus, in bits.
	static width_limit = 64;

	// The ways a bus's value is written (format).
	static bases = [{ value: "hex", label: "Hexadecimal", aliases: "hexadecimal 16" }, { value: "decimal", label: "Decimal", aliases: "dec 10" }, { value: "binary", label: "Binary", aliases: "bin 2" }];


	/////////// APIs

	/*
		A bus's name read: { stem, first, last, width }, or null for a name that is none (see the header). Wider than
		width_limit it is none either.
	*/
	static parse(name) {
		if (typeof name !== "string" || !name.endsWith(']')) return null;
		const match = /^(.+)\[(\d{1,6})\.\.(\d{1,6})\]$/.exec(name);
		if (!match) return null;
		const first = Number(match[2]);
		const last = Number(match[3]);
		const width = Math.abs(first - last) + 1;
		return width > this.width_limit ? null : { stem: match[1], first: first, last: last, width: width };
	}

	// The names of a bus's bits, the least significant first, from its name as parse reads it.
	static members(bus) {
		const names = [];
		const step = bus.first > bus.last ? 1 : -1;
		for (let bit = 0; bit < bus.width; bit++) names.push(bus.stem + (bus.last + step * bit));
		return names;
	}

	// How many bits a name has.
	static name_width(name) {
		const bus = this.parse(name);
		return bus ? bus.width : 1;
	}

	// How many bits each of a part's pins has, in the order of its terminals; 0 for one that takes the width of its net, null for a plain name, which fits any.
	static widths(part) {
		const definition = Parts.types[part.type];
		if (definition.widths) return definition.widths(part);
		const name = Parts.net_name(part);
		if (name !== null) return [part.type === "net_label" && !this.parse(name) ? null : this.name_width(name)];
		const widths = [];
		const names = definition.block ? Parts.pin_names(part) : null;
		for (let index = 0; index < Parts.offsets(part).length; index++) widths.push(names ? this.name_width(names[index]) : 1);
		return widths;
	}

	/*
		Joins the bits of every bus among a schematic's connections (see the header): terminals, [{ part, index, key }]; sets,
		{ has(key), add(key), find(key), join(a, b) }. Returns { problems, width(root), bits(root) }: problems, [{ message,
		elements }], elements the ids of the parts whose pins do not fit; width, how many bits a net has, by its root; bits,
		the roots of its bits, the least significant first, for a net one bit wide the net alone.
	*/
	static join(terminals, sets) {
		const problems = [];
		const wide = new Map();
		const result = { problems: problems, width: (root) => wide.has(root) ? wide.get(root) : 1, bits: (root) => this.#bits(root, wide, sets.find) };
		const groups = this.#groups(terminals, sets.find);
		if (!groups) return result;
		for (const [root, pins] of groups) {
			const width = this.#settle(pins, problems);
			if (width > 1) wide.set(root, width);
		}
		// The bits' keys, then what joins them: names, and the parts that split a bus.
		for (const [root, width] of wide)
			for (let bit = 0; bit < width; bit++) sets.add(this.#key(root, bit));
		for (const [root, pins] of groups) {
			const width = result.width(root);
			for (const { part } of pins) {
				const bus = this.parse(Parts.net_name(part));
				if (!bus || bus.width !== width) continue;
				const names = this.members(bus);
				for (let bit = 0; bit < width; bit++) {
					sets.add("name:" + names[bit]);
					sets.join(width > 1 ? this.#key(root, bit) : root, "name:" + names[bit]);
				}
			}
		}
		const split = new Map();
		for (const { part, index, key } of terminals) {
			if (!Parts.types[part.type].joins) continue;
			if (!split.has(part)) split.set(part, []);
			split.get(part)[index] = sets.find(key);
		}
		for (const [part, roots] of split) {
			for (const [pin, bit, other, place] of Parts.types[part.type].joins(part)) {
				const from = this.#bit(roots[pin], bit, wide);
				const to = this.#bit(roots[other], place, wide);
				if (from !== null && to !== null) sets.join(from, to);
			}
		}
		return result;
	}

	/*
		The values of a net's bits as text: bits, places in Logic.values, the least significant first; base as in bases. One
		bit: 0, 1, Z when nothing drives it, X when it is unknown (weak ones as strong ones). Several: binary, a digit
		each; hexadecimal, one for four bits, X where one of them is unknown and Z where none is driven; decimal, or X
		when any is unknown. marked: with 0x or 0b before it, so that no base is taken for another.
	*/
	static format(bits, base = "hex", marked = true) {
		if (bits.length === 1) return this.digit(bits[0]);
		if (base === "decimal") {
			let value = 0n;
			let open = 0;
			let unknown = false;
			for (let bit = bits.length - 1; bit >= 0; bit--) {
				const digit = this.digit(bits[bit]);
				if (digit === 'Z') open++;
				if (digit === 'Z' || digit === 'X') unknown = true;
				value = value * 2n + (digit === '1' ? 1n : 0n);
			}
			if (open === bits.length) return 'Z';
			return unknown ? 'X' : String(value);
		}
		let text = '';
		const size = base === "binary" ? 1 : 4;
		for (let from = 0; from < bits.length; from += size) text = this.#digit_of(bits.slice(from, from + size)) + text;
		return (marked ? (base === "binary" ? "0b" : "0x") : '') + text;
	}

	// One bit as a digit: 0, 1, Z or X (format).
	static digit(value) {
		if (value === Logic.open) return 'Z';
		const read = Logic.read(value);
		return read === Logic.low ? '0' : read === Logic.high ? '1' : 'X';
	}

	// The letters of a number's bits, the least significant first, as Logic.js takes a source's values.
	static letters(value, width) {
		let letters = '';
		let rest = BigInt(value);
		for (let bit = 0; bit < width; bit++) {
			letters += rest & 1n ? '1' : '0';
			rest >>= 1n;
		}
		return letters;
	}


	/////////// Helpers

	static #key(root, bit) {
		return "bit:" + root + ':' + bit;
	}

	static #bits(root, wide, find) {
		if (!wide.has(root)) return [root];
		const bits = [];
		for (let bit = 0; bit < wide.get(root); bit++) bits.push(find(this.#key(root, bit)));
		return bits;
	}

	// The key of one bit of a net, or null when the net is not that wide.
	static #bit(root, bit, wide) {
		if (root === undefined) return null;
		if (!wide.has(root)) return bit === 0 ? root : null;
		return bit < wide.get(root) ? this.#key(root, bit) : null;
	}

	// The nets that a pin of other than one bit is on, Map(root -> [{ part, index, width }], every pin of them), or null when there is none.
	static #groups(terminals, find) {
		const wide = new Set();
		const pins = [];
		const known = new Map();
		for (const { part, index, key } of terminals) {
			if (!known.has(part)) known.set(part, this.widths(part));
			const width = known.get(part)[index];
			pins.push({ part: part, index: index, key: key, width: width });
			if (width !== 1 && width !== null) wide.add(find(key));
		}
		if (!wide.size) return null;
		const groups = new Map();
		for (const pin of pins) {
			const root = find(pin.key);
			if (!wide.has(root)) continue;
			if (!groups.has(root)) groups.set(root, []);
			groups.get(root).push(pin);
		}
		return groups;
	}

	/*
		The width of a net from the pins on it: that of its parts' pins, or where they are all of any width, of its names.
		A net of one bit whose name is a bus's keeps the plain name. A mismatch goes into problems, and the net counts as
		one bit wide.
	*/
	static #settle(pins, problems) {
		let named = null;
		let first = null;
		for (const pin of pins) {
			if (!pin.width) continue;
			const marker = Parts.types[pin.part.type].marker && pin.part.type !== "port";
			if (marker) {
				if (!named || (named.width === 1 && pin.width > 1)) named = pin;
				continue;
			}
			if (!first) first = pin;
			if (pin.width === first.width) continue;
			problems.push({ message: this.#pin_text(first) + " and " + this.#pin_text(pin) + " are on one net, but a wire has one width. Take single bits out of a bus with a bus splitter, or by their names, as D3 of D[7..0].", elements: [first.part.id, pin.part.id] });
			return 1;
		}
		if (!first) return named ? named.width : 1;
		for (const pin of pins) {
			if (first.width === 1 || !pin.width || pin.width === first.width) continue;
			const name = Parts.name_of(pin.part);
			problems.push({ message: this.#pin_text(first) + " is on " + (name ? "the net named " + name + " (" + pin.part.id + "), which is " + this.#bits_text(pin.width) + " wide" : "one net with " + pin.part.id + ", which is one bit wide") + ". Name a bus of " + first.width + " bits as D[" + (first.width - 1) + "..0], and take single bits out of it with a bus splitter or by their names, as D3.", elements: [first.part.id, pin.part.id] });
			return 1;
		}
		return first.width;
	}

	static #pin_text(pin) {
		const names = Parts.pin_names(pin.part);
		return pin.part.id + (names ? "'s " + names[pin.index] : '') + " (" + this.#bits_text(pin.width) + ')';
	}

	static #bits_text(count) {
		return count === 1 ? "1 bit" : count + " bits";
	}

	// Up to four bits as one digit of base 2 or 16 (format).
	static #digit_of(bits) {
		let value = 0;
		let open = 0;
		let unknown = false;
		for (let bit = bits.length - 1; bit >= 0; bit--) {
			const digit = this.digit(bits[bit]);
			if (digit === 'Z') open++;
			if (digit === 'Z' || digit === 'X') unknown = true;
			value = value * 2 + (digit === '1' ? 1 : 0);
		}
		if (open === bits.length) return 'Z';
		return unknown ? 'X' : value.toString(16).toUpperCase();
	}
}
