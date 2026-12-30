/*
	circuit_simulator: the tests of what is in a circuit's memories (roadmap step 7.3). Memories.js: the text of a memory's words, read and written again; who gives a memory its words, the instance, one around
	it, or the definition; several memories side by side as one; and an edit, which changes the words where they are given. HexFiles.js: files, there and back, against files that GNU objcopy 2.42 wrote and against
	the rules of Intel's specification. The engine (Behavior.js, Logic.js, Simulation.js): a memory that starts with its contents, with a supply and without one, new contents and single words while it runs, and the reads and writes that it tells of.
	Then a circuit's file with all of it (Circuit.js).
	Each test returns checks in the validation tests' shape, { label, value, limit, unit, passed }.
*/
const { tools } = require("./draw.js");

/*
	Files of other programs. Forty bytes, byte n being 37 n + 11, the lowest eight bits of it, as GNU objcopy 2.42 writes them:
	objcopy -I binary -O ihex --change-addresses ADDRESS. From 0xFFF0 on it has records of types 02 and 03, from 0x1FFFF0 on of types 04 and 05.
*/
const objcopy = {
	0: ":100000000B30557A9FC4E90E33587DA2C7EC1136E8\r\n:100010005B80A5CAEF14395E83A8CDF2173C6186D8\r\n:08002000ABD0F51A3F6489AE74\r\n:00000001FF\r\n",
	0xFFF0: ":10FFF0000B30557A9FC4E90E33587DA2C7EC1136F9\r\n:020000021000EC\r\n:100000005B80A5CAEF14395E83A8CDF2173C6186E8\r\n:08001000ABD0F51A3F6489AE84\r\n:040000030000FFF00A\r\n:00000001FF\r\n",
	0x1FFFF0: ":02000004001FDB\r\n:10FFF0000B30557A9FC4E90E33587DA2C7EC1136F9\r\n:020000040020DA\r\n:100000005B80A5CAEF14395E83A8CDF2173C6186E8\r\n:08001000ABD0F51A3F6489AE84\r\n:04000005001FFFF0E9\r\n:00000001FF\r\n"
};

function tests(lookup) {
	const circuit = lookup("Circuit");
	const blocks = lookup("Blocks");
	const memories = lookup("Memories");
	const files = lookup("HexFiles");
	const parts = lookup("Parts");
	const { check, same, says, drawn, define, session, part_of, example } = tools(lookup);

	// Numbers that look random and are the same each time.
	const seeded = (seed) => () => {
		seed = Math.imul(seed ^ seed >>> 15, seed | 1);
		seed ^= seed + Math.imul(seed ^ seed >>> 7, seed | 61);
		return ((seed ^ seed >>> 14) >>> 0) / 4294967296;
	};
	// Words of a memory of a shape, made at random; unknown: how many of them nobody knows, a part of all.
	const some = (shape, random, unknown) => {
		const words = memories.blank(shape);
		for (let word = 0; word < shape.words; word++) {
			words.known[word] = random() < unknown ? 0 : 1;
			words.values[word] = words.known[word] ? Math.floor(random() * 2 ** shape.width) : 0;
		}
		return words;
	};
	// Words as a list to compare: 3 1F ? 0.
	const shown = ({ values, known }, first = 0, count = values.length) => {
		const list = [];
		for (let word = first; word < Math.min(values.length, first + count); word++) list.push(known[word] ? values[word].toString(16).toUpperCase() : '?');
		return list.join(' ');
	};
	// Whether two sets of words are the same; the first that is not, in words.
	const equal = (one, other) => {
		if (one.values.length !== other.values.length) return "other lengths";
		for (let word = 0; word < one.values.length; word++)
			if (one.known[word] !== other.known[word] || (one.known[word] && one.values[word] !== other.values[word])) return "word " + word + " is " + shown(one, word, 1) + " and not " + shown(other, word, 1);
		return "the same";
	};
	const given_words = (list, words) => {
		const all = { values: new Uint32Array(words), known: new Uint8Array(words) };
		for (const [word, value] of list.entries()) {
			all.values[word] = value;
			all.known[word] = 1;
		}
		return all;
	};
	// A text's lines on one, to compare.
	const lined = (text) => text.trimEnd().replace(/\r?\n/g, " / ");
	const list_of = (set) => Array.from(set).sort((one, other) => one - other).join(' ');

	// A memory of 16 words of a number of bits with plain times, written while nWE is low, and one that takes its word at the clock's edge.
	const ram_text = (width) => "memory M[16][" + (width - 1) + "..0]\nif !nWE: M[A] = D\nQ = M[A]\ndelay A to Q: 100 ns\ndelay nWE, D to Q: 20 ns";
	const ram_ports = (width) => [["A[3..0]", "input"], ["D[" + (width - 1) + "..0]", "input"], ["nWE", "input"], ["Q[" + (width - 1) + "..0]", "output"]];
	const add_ram = (project, id, width, text = ram_text(width)) => {
		const type = define(project, id, "RAM " + width, ram_ports(width), []);
		for (const block of project.blocks)
			if (block.id === id) Object.assign(block, { behavior: text, level: "behavior" });
		blocks.bind(project.blocks);
		return type;
	};
	/*
		A project with a memory of 16 words of 8 bits made of two of 4 bits, and once more inside a block that has nothing else: { project, wide, box }, the types of the two. The one of 8 bits names what is in both
		M, the upper half first, and has a behavior of its own too.
	*/
	const nested = () => {
		const project = circuit.empty();
		const half = add_ram(project, "half", 4);
		const wide = define(project, "wide", "RAM 8", ram_ports(8), [[half, ["A[3..0]", "D[7..4]", "nWE", "Q[7..4]"]], [half, ["A[3..0]", "D[3..0]", "nWE", "Q[3..0]"]]]);
		const block = blocks.find(project, "wide");
		Object.assign(block, { behavior: ram_text(8), memories: { M: ["X1.M", "X2.M"] } });
		blocks.bind(project.blocks);
		const box = define(project, "box", "Box", ram_ports(8), [[wide, ["A[3..0]", "D[7..0]", "nWE", "Q[7..0]"]]]);
		return { project: project, wide: wide, box: box };
	};
	// A bench for a type with those pins: its address, its data and nWE set by hand; the block is X1, and more ones of its kind can follow.
	const bench = (type, project, width = 8, level = null) => {
		const more = [["logic_bus_input", { width: 4, value: 0 }, ["A[3..0]"]], ["logic_bus_input", { width: width, value: 0 }, ["D[" + (width - 1) + "..0]"]], ["logic_input", { on: true }, ["nWE"]]];
		const nets = {};
		for (const [name] of ram_ports(width)) nets[name] = name;
		return drawn(type, 5, [{ nets: nets, level: level }], {}, more, project);
	};
	// A chip of the library that is a memory, with its contents and its pins on nets of their own name: its address from a bus, and more parts. supply: its voltage, or a pulse's values.
	const chip = (type, address, more, contents, supply = 5) => {
		const nets = {};
		for (const { name } of blocks.pins(blocks.library(type))) nets[name] = name;
		const document = drawn(type, supply, [{ nets: nets }], {}, more.concat([["logic_bus_input", { width: address, value: 0 }, ["A[" + (address - 1) + "..0]"]]]));
		document.parts[0].contents = contents;
		return document;
	};
	// What the simulation tells of every word, to compare with what it was given.
	const told = ({ live }) => {
		const known = new Uint8Array(live.values.length);
		for (const [word, unknown] of live.unknowns.entries()) known[word] = unknown === 0 ? 1 : 0;
		return { values: live.values, known: known };
	};
	return [
		{
			id: "memories_text",
			group: "Memories",
			title: "The words of a memory as a text",
			about: "Words made at random, for memories of 1 to 65,536 words of 1 to 32 bits, that start with nothing known, with 0 or with every bit 1, printed and read again: the same words. What a text can have: addresses, lines without one, comments, 0x and commas. And every mistake, with its line and all the rest read.",
			run: () => {
				const checks = [];
				const random = seeded(7);
				let wrong = null;
				let count = 0;
				for (const words of [1, 2, 16, 100, 2048, 65536])
					for (const width of [1, 4, 7, 8, 16, 31, 32])
						for (const start of [null, 0, 2 ** width - 1]) {
							const shape = { words: words, width: width, start: start };
							// Where the memory starts with something, a word that nobody knows would read as that.
							for (const unknown of start === null ? [0, 0.4, 0.97] : [0]) {
								const made = some(shape, random, unknown);
								const read = memories.read(memories.print(shape, made), shape);
								const found = equal(read, made);
								if (found !== "the same" || read.problem) wrong = wrong || JSON.stringify(shape) + ": " + (read.problem || found);
								count++;
							}
						}
				checks.push(check(count + " memories, printed and read", !wrong, wrong || "the same", "the same"));
				const small = { words: 20, width: 8, start: 0 };
				checks.push(same("Nothing to say", JSON.stringify(memories.print(small, memories.blank(small))), `""`));
				checks.push(same("Printed", lined(memories.print(small, given_words([1, 0, 255, 16], 20))), "00: 01 / 02: FF 10"));
				checks.push(same("Every line begins at a multiple of 16", lined(memories.print({ words: 40, width: 4, start: null }, given_words([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0, 1, 2], 40))), "00: 1 2 3 4 5 6 7 8 9 A B C D E F 0 / 10: 1 2"));
				const read = memories.read("// the program\n1E 2f; comment\n0x05, 6 # another\n10: FF\n\n 0x0a : 9", small);
				checks.push(same("Read", shown(read), "1E 2F 5 6 0 0 0 0 0 0 9 0 0 0 0 0 FF 0 0 0"), same("Its mistakes", read.problem, null));
				let given = '';
				for (const one of read.given) given += one;
				checks.push(same("Which words it gives", given, "11110000001000001000"));
				for (const [text, problem, words] of [
					["01\n02 xy 04", "Line 2: “xy” is no hexadecimal number.", "1 2 0 4"], ["100 02", "Line 1: 100 does not fit into 8 bits.", "0 2 0 0"], ["13: 01 02", "Line 1: the memory has 20 words, up to address 13.", "0 0 0 0"],
					["-1", "Line 1: “-1” is no hexadecimal number.", "0 0 0 0"], ["1000: 1", "Line 1: the memory has 20 words, up to address 13.", "0 0 0 0"]
				]) {
					const damaged = memories.read(text, small);
					checks.push(same(JSON.stringify(text), damaged.problem + ' ' + shown(damaged, 0, 4), problem + ' ' + words));
				}
				return checks;
			}
		},
		{
			id: "memories_bin",
			group: "Memories",
			title: "A .bin, there and back",
			about: "Words made at random written as the bytes of a .bin and read again, for words of 1 to 32 bits: the same. A word of up to 8 bits is one byte, of up to 16 two, the lowest first, and any wider one four. A file that is shorter fills the first words; one that is longer, or has a word that is too large, is not read, and says why.",
			run: () => {
				const checks = [];
				const random = seeded(11);
				let wrong = null;
				for (const [words, width] of [[16, 1], [16, 4], [2048, 8], [100, 9], [2048, 16], [77, 20], [500, 32]]) {
					const shape = { words: words, width: width, start: null };
					const made = some(shape, random, 0);
					const bytes = files.to_bin(shape, made);
					const found = files.from_bin(shape, bytes);
					const size = words * (width <= 8 ? 1 : width <= 16 ? 2 : 4);
					if (bytes.length !== size || found.problem || equal(found, made) !== "the same") wrong = wrong || width + " bits: " + (found.problem || bytes.length + " bytes, " + equal(found, made));
				}
				checks.push(check("Seven memories", !wrong, wrong || "the same", "the same"));
				const wide = { words: 4, width: 12, start: null };
				checks.push(same("ABC 0 ? 123 in twos, lowest first", Array.from(files.to_bin(wide, { values: Uint32Array.from([0xABC, 0, 7, 0x123]), known: Uint8Array.from([1, 1, 0, 1]) })).join(' '), "188 10 0 0 0 0 35 1"));
				checks.push(same("A shorter file", shown(files.from_bin(wide, Uint8Array.from([1, 2, 3]))), "201 ? ? ?"));
				checks.push(same("One byte too many", files.from_bin(wide, new Uint8Array(9)).problem, "It has something at address 0x8, and the memory ends at 0x7: it holds 4 words of 12 bits, 2 bytes each."));
				checks.push(same("A word too large", files.from_bin(wide, Uint8Array.from([0, 0, 0, 16])).problem, "The word at address 0x1 is 0x1000, more than 12 bits hold."));
				checks.push(same("A byte too large for 4 bits", files.from_bin({ words: 16, width: 4, start: null }, Uint8Array.from([3, 255])).problem, "The word at address 0x1 is 0xFF, more than 4 bits hold."));
				return checks;
			}
		},
		{
			id: "memories_hex",
			group: "Memories",
			title: "An Intel HEX file, there and back",
			about: "Forty known bytes in three files that GNU objcopy wrote, with a segment's base, a linear one and the records of where a processor starts: read as they are. The first one written here is the same text. Then words made at random, many of them unknown, for memories of up to 65,536 words of 32 bits, whose addresses need records of type 04: the same words. Every record's checksum is worked out by the test too.",
			run: () => {
				const checks = [];
				const wanted = [];
				for (let index = 0; index < 40; index++) wanted.push((37 * index + 11) % 256);
				for (const [address, text] of Object.entries(objcopy)) {
					const first = Number(address);
					// A byte is a word here, or a quarter of one where the memory would be too long.
					const each = first > 65000 ? 4 : 1;
					const shape = { words: Math.min(65536, Math.ceil((first + 40) / each)), width: each === 4 ? 32 : 8, start: null };
					if (first > 262143) {
						checks.push(says("objcopy's file from " + address + " in 262,144 bytes", files.from_hex(shape, text).problem, "It has something at address 0x200017, and the memory ends at 0x3FFFF"));
						continue;
					}
					const read = files.from_hex(shape, text);
					const found = [];
					for (let index = 0; index < 40 && !read.problem; index++) found.push(Math.floor(read.values[Math.floor((first + index) / each)] / 256 ** ((first + index) % each)) % 256);
					checks.push(same("objcopy's file from " + address, read.problem || found.join(' '), wanted.join(' ')));
					let known = 0;
					for (const one of read.known || []) known += one;
					checks.push(same("Its words, " + 8 * each + " bits each", known, 40 / each));
				}
				const plain = { words: 40, width: 8, start: null };
				checks.push(same("The first, written here", lined(files.to_hex(plain, given_words(wanted, 40))), lined(objcopy[0])));
				const random = seeded(23);
				let wrong = null;
				let records = 0;
				for (const [words, width, unknown] of [[16, 4, 0.5], [16, 8, 0], [2048, 8, 0.3], [2048, 16, 0.6], [65536, 8, 0.01], [65536, 32, 0.4], [3, 24, 0], [1, 1, 1]]) {
					const shape = { words: words, width: width, start: null };
					const made = some(shape, random, unknown);
					const text = files.to_hex(shape, made);
					const read = files.from_hex(shape, text);
					if (read.problem || equal(read, made) !== "the same") wrong = wrong || words + " words of " + width + ": " + (read.problem || equal(read, made));
					for (const line of text.trimEnd().split('\n')) {
						const bytes = Buffer.from(line.slice(1), "hex");
						let sum = 0;
						for (const byte of bytes) sum = (sum + byte) % 256;
						if (line[0] !== ':' || sum || bytes.length !== bytes[0] + 5 || bytes[0] > 16) wrong = wrong || "the record " + line;
						records++;
					}
				}
				checks.push(check("Eight memories, " + records + " records", !wrong, wrong || "the same", "the same"));
				checks.push(same("A word of 65,536 of 32 bits has the address 0x3FFFC", lined(files.to_hex({ words: 65536, width: 32, start: null }, { values: new Uint32Array(65536).fill(0x01020304), known: new Uint8Array(65536).fill(1, 65535) })), ":020000040003F7 / :04FFFC0004030201F7 / :00000001FF"));
				return checks;
			}
		},
		{
			id: "memories_hex_mistakes",
			group: "Memories",
			title: "Damaged Intel HEX files",
			about: "Each rule of the format broken in one line: nothing is read, and the sentence names the line and what is wrong. A segment's offset runs over within its 64 kilobytes, as the specification says.",
			run: () => {
				const checks = [];
				const shape = { words: 256, width: 8, start: null };
				const end = ":00000001FF";
				for (const [label, text, problem] of [
					["Another digit", ":0100000005FB\n" + end, "Line 1: its checksum is FB and should be FA: the file is damaged."], ["Its end alone", end + '\n', null], ["Text", "hello\n" + end, "Line 1: a record starts with a colon."],
					["An odd digit", ":0100000005F\n" + end, "Line 1: after its colon a record has pairs of hexadecimal digits."], ["Cut", ":010000\n" + end, "Line 1: the record is cut short."],
					["A wrong length", "\n:0200000005F9\n" + end, "Line 2: the record says that it has 2 data bytes, and it has 1."], ["No end", ":0100000005FA\n", "The record that ends the file, :00000001FF, is missing: it was cut short."],
					["After the end", end + "\n:0100000005FA", "Line 2: there is something after the record that ends the file."], ["Type 06", ":00000006FA\n" + end, "Line 1: there is no record of type 06."],
					["A base of one byte", ":0100000400FB\n" + end, "Line 1: a record of type 04 has 2 data bytes."], ["Past the end", ":0101000005F9\n" + end, "It has something at address 0x100, and the memory ends at 0xFF: it holds 256 words of 8 bits."], ["Nothing", '', "The record that ends the file, :00000001FF, is missing: it was cut short."]
				]) checks.push(same(label, files.from_hex(shape, text).problem || null, problem));
				// SBA + ([DRLO + DRI] MOD 64K), page 9 of the specification: at offset FFFF of the segment at 0 the second byte is at 0 again, and in a linear one at 10000.
				const large = { words: 65536, width: 16, start: null };
				const over = files.from_hex(large, ":020000020000FC\n:02FFFF000102FD\n:0100010003FB\n:01FFFE0004FE\n" + end);
				checks.push(same("Over the end of a segment", over.problem || shown(over, 0, 1) + ' ' + shown(over, 32767, 1), "302 104"));
				const along = files.from_hex(large, ":020000040000FA\n:02FFFF000102FD\n:01FFFE0004FE\n:020000040001F9\n:0100010003FB\n" + end);
				checks.push(same("Along a linear address", along.problem || shown(along, 32767, 2), "104 302"));
				return checks;
			}
		},
		{
			id: "memories_given",
			group: "Memories",
			title: "Who gives a memory its words",
			about: "A memory of 8 bits made of two of 4 bits, inside another block. What each instance says of it, by its path or as a lane, from the inside out: the outermost wins, for the whole memory. A block's memory of several lanes is the same whether it runs from its behavior or as it is drawn, and so are the netlist's contents, bit for bit.",
			run: () => {
				const checks = [];
				const { project, box } = nested();
				const document = bench(box, project);
				const outer = part_of(document, "X1");
				const middle = blocks.find(document, "box").parts[8];
				checks.push(same("The part inside the box", middle.id + ' ' + blocks.of(document, middle).id, "X1 wide"));
				const inner = [];
				for (const part of blocks.find(document, "wide").parts)
					if (blocks.is(part)) inner.push(part);
				const keys = (part) => {
					const list = [];
					for (const { key, words, width } of memories.of(document, part)) list.push(key + ' ' + words + 'x' + width);
					return list.join(", ");
				};
				checks.push(same("The box's memories", keys(outer), "X1.M 16x8"));
				checks.push(same("Its lanes, the upper first", JSON.stringify(memories.lanes(document, "X1.X1.M")), JSON.stringify([{ id: "X1.X1.X1", name: 'M', width: 4 }, { id: "X1.X1.X2", name: 'M', width: 4 }])));
				const start = () => shown(memories.held(document, "X1.X1.M"), 0, 4);
				checks.push(same("Nobody gives any", start(), "? ? ? ?"));
				// The definition's own: the lower half only, then both.
				inner[1].contents = { M: "0: 5 6 7" };
				checks.push(same("The lower half", shown(memories.held(document, "X1.X1.X2.M"), 0, 4) + " / " + start(), "5 6 7 ? / ? ? ? ?"));
				inner[0].contents = { M: "0: 1 2" };
				checks.push(same("Both halves", start(), "15 26 ? ?"));
				middle.contents = { M: "0: AA BB\n3: CC" };
				checks.push(same("The instance in the box, as M", start() + " / " + shown(memories.held(document, "X1.X1.X1.M"), 0, 4) + " / " + shown(memories.held(document, "X1.X1.X2.M"), 0, 4), "AA BB ? CC / A B ? C / A B ? C"));
				outer.contents = { "X1.X2.M": "1: 9" };
				checks.push(same("The box, the lower lane by its path", start() + " / " + shown(memories.held(document, "X1.X1.X2.M"), 0, 4), "AA BB ? CC / ? 9 ? ?"));
				outer.contents = { "X1.M": "2: 12" };
				checks.push(same("The box, all of it", start() + " / " + shown(memories.held(document, "X1.X1.X1.M"), 0, 4), "? ? 12 ? / ? ? 1 ?"));
				const text = (id) => JSON.stringify(memories.netlist(document, id));
				outer.contents = { "X1.M": "0: 12 34\n8: 56" };
				checks.push(same("In the netlist, drawn", text("X1.X1.X1") + ' ' + text("X1.X1.X2"), `{"M":[[0,[1,3]],[8,[5]]]} {"M":[[0,[2,4]],[8,[6]]]}`));
				checks.push(same("In the netlist, from its behavior", text("X1.X1"), `{"M":[[0,[18,52]],[8,[86]]]}`));
				middle.level = "behavior";
				checks.push(same("Its lanes from its behavior", JSON.stringify(memories.lanes(document, "X1.X1.M")), JSON.stringify([{ id: "X1.X1", name: 'M', width: 8 }])));
				checks.push(same("No such memory", String(memories.shape(document, document.parts, "X1.M")) + ' ' + String(memories.held(document, "X1.X9.M")) + ' ' + memories.lanes(document, "X7.M").length, "null null 0"));
				return checks;
			}
		},
		{
			id: "memories_lane_gone",
			group: "Memories",
			title: "One of the memories side by side is taken out",
			about: "The block of 8 bits made of two chips of 4 bits has its words from its instance. Without the lower chip nobody knows any more which of the bits the upper one has, so it starts with nothing known, and not with the lower chip's bits. Without one of the block's ports besides, its behavior cannot be read, and so it has no memory of 8 bits at all: the circuit is compiled all the same, and once chip and port are back everything is as before.",
			run: () => {
				const checks = [];
				const { project, wide } = nested();
				const document = bench(wide, project);
				const block = blocks.find(document, "wide");
				part_of(document, "X1").contents = { M: "0: 12 34" };
				const whole = block.parts;
				const chips = [];
				for (const part of whole)
					if (blocks.is(part)) chips.push(part);
				const without = (...gone) => {
					block.parts = [];
					for (const part of whole)
						if (!gone.includes(part)) block.parts.push(part);
					blocks.bind(document.blocks);
				};
				const state = (key) => {
					const held = memories.held(document, key);
					return held ? shown(held, 0, 3) : "none";
				};
				const compiled = () => circuit.compile(document).netlist.logic !== null;
				const upper = () => state("X1." + chips[0].id + ".M");
				checks.push(same("Both chips", state("X1.M") + " / " + upper(), "12 34 ? / 1 3 ?"));
				without(chips[1]);
				checks.push(same("Without the lower chip", state("X1.M") + " / " + upper(), "12 34 ? / ? ? ?"), same("It is compiled", compiled(), true));
				without(chips[1], whole[0]);
				checks.push(same("Without " + whole[0].type + ' ' + whole[0].name + " too", state("X1.M") + " / " + upper(), "none / ? ? ?"), same("It is compiled", compiled(), true));
				without(chips[0], whole[0]);
				checks.push(same("Without the upper chip in its place", state("X1.M") + " / " + state("X1." + chips[1].id + ".M"), "none / ? ? ?"), same("It is compiled", compiled(), true));
				without();
				checks.push(same("Both chips again", state("X1.M") + " / " + upper(), "12 34 ? / 1 3 ?"));
				return checks;
			}
		},
		{
			id: "memories_power_on",
			group: "Memories",
			title: "A memory starts with its contents",
			about: "The 74F189 and the 28C16 of the library, and a memory made of two inside another block, drawn and from its behavior, each given words made at random: after the power comes on, every address gives its word at the outputs, the 74F189's their complement, and a word that nobody gives is what the memory has by itself, unknown in a RAM and FF in an erased EEPROM. The simulation tells the same of every word.",
			run: () => {
				const checks = [];
				const random = seeded(5);
				for (const [type, address, outputs, more, start, turned] of [
					["library:74f189", 4, ["nO4", "nO3", "nO2", "nO1"], [["logic_input", { on: false }, ["nCS"]], ["logic_input", { on: true }, ["nWE"]]], null, true],
					["library:28c16", 11, ["IO7", "IO6", "IO5", "IO4", "IO3", "IO2", "IO1", "IO0"], [["logic_input", { on: false }, ["nCE"]], ["logic_input", { on: false }, ["nOE"]], ["logic_input", { on: true }, ["nWE"]]], 255, false]
				]) {
					const shape = { words: 2 ** address, width: outputs.length, start: start };
					const made = some(shape, random, start === null ? 0.3 : 0);
					const document = chip(type, address, more, { M: memories.print(shape, made) });
					const run = session(document, document.parts[0].id + ".M");
					let wrong = null;
					for (let word = 0; word < shape.words && !wrong; word += word < 20 ? 1 : 97) {
						run.set({ ["A[" + (address - 1) + "..0]"]: word });
						run.go(1e-6);
						let letters = '';
						for (const output of outputs) letters += run.value(output);
						let wanted = '';
						for (let bit = shape.width - 1; bit >= 0; bit--) wanted += !made.known[word] ? 'X' : String(made.values[word] >> bit & 1 ^ (turned ? 1 : 0));
						if (letters !== wanted) wrong = "word " + word + " gives " + letters + " and not " + wanted;
					}
					checks.push(check(type.slice(8) + ", its outputs", !wrong, wrong || "its words", "its words"));
					checks.push(same(type.slice(8) + ", as the simulation tells it", equal(told(run), made), "the same"));
				}
				for (const level of ["drawn", "behavior"]) {
					const { project, box } = nested();
					const document = bench(box, project);
					for (const part of blocks.find(document, "box").parts)
						if (blocks.is(part)) part.level = level;
					const shape = { words: 16, width: 8, start: null };
					const made = some(shape, random, 0.2);
					part_of(document, "X1").contents = { "X1.M": memories.print(shape, made) };
					const run = session(document, "X1.X1.M");
					let found = '';
					let wanted = '';
					for (let word = 0; word < 16; word++) {
						run.set({ "A[3..0]": word });
						run.go(1e-6);
						found += ' ' + run.value("Q[7..0]");
						wanted += ' ' + (made.known[word] ? "0x" + memories.hex(made.values[word], 2) : "0xXX");
					}
					checks.push(same("Two of 4 bits, " + level, found, wanted));
				}
				return checks;
			}
		},
		{
			id: "memories_unpowered",
			group: "Memories",
			title: "A memory chip without a supply",
			about: "The 74F189 and the 28C16 of the library, each given words made at random. With nothing on its pins, as a copy is that was just pasted, the simulation tells of those very words, which the grid shows and Keep as it is now saves; new contents go into it, and a word that is changed by hand. With a supply that comes on after 1 µs it tells the same before that and after it.",
			run: () => {
				const checks = [];
				const random = seeded(11);
				for (const [type, address, width, start, more] of [
					["library:74f189", 4, 4, null, [["logic_input", { on: false }, ["nCS"]], ["logic_input", { on: true }, ["nWE"]]]],
					["library:28c16", 11, 8, 255, [["logic_input", { on: false }, ["nCE"]], ["logic_input", { on: false }, ["nOE"]], ["logic_input", { on: true }, ["nWE"]]]]
				]) {
					const name = type.slice(8);
					const shape = { words: 2 ** address, width: width, start: start };
					const [made, next] = [some(shape, random, start === null ? 0.3 : 0), some(shape, random, 0)];
					const alone = circuit.empty();
					const own = blocks.import(alone, type);
					blocks.bind(alone.blocks);
					alone.parts.push(Object.assign(parts.create(own, 0, 0, alone.parts), { contents: { M: memories.print(shape, made) } }));
					const pasted = session(alone, alone.parts[0].id + ".M");
					checks.push(same(name + ", with nothing on its pins", equal(told(pasted), made), "the same"));
					pasted.change(() => alone.parts[0].contents = { M: memories.print(shape, next) });
					pasted.go(1e-6);
					checks.push(same(name + ", and new contents", equal(told(pasted), next), "the same"));
					pasted.poke(3, 9);
					pasted.go(1e-6);
					[next.values[3], next.known[3]] = [9, 1];
					checks.push(same(name + ", and a word by hand", equal(told(pasted), next), "the same"));
					const document = chip(type, address, more, { M: memories.print(shape, made) }, { low: 0, high: 5, delay: 1e-6, rise: 1e-7, fall: 1e-7, width: 1, period: 2 });
					const run = session(document, document.parts[0].id + ".M");
					for (const [when, seconds] of [["before its supply comes on", 5e-7], ["after it", 2e-6]]) {
						run.go(seconds);
						checks.push(same(name + ", " + when, equal(told(run), made), "the same"));
					}
				}
				return checks;
			}
		},
		{
			id: "memories_refill",
			group: "Memories",
			title: "New words while it runs",
			about: "A memory that a circuit has written into gets other contents while it runs: only the words that differ between the old contents and the new change, what the circuit wrote elsewhere stays, and the outputs follow at once where the word at their address changed. A single word set by hand changes whatever is in it, in both lanes of a memory that has two, also to one that nobody knows. A circuit without its memory's words starts anew with them.",
			run: () => {
				const checks = [];
				const { project, wide } = nested();
				for (const level of ["behavior", "drawn"]) {
					const document = bench(wide, JSON.parse(JSON.stringify(project)), 8, level);
					part_of(document, "X1").contents = { M: "0: 01 02 03 04" };
					const run = session(document, "X1.M");
					const now = () => {
						const list = [];
						for (let word = 0; word < 6; word++) list.push(run.live.text(word, 2));
						return list.join(' ');
					};
					run.go(1e-6);
					checks.push(same(level + ": at the start", now(), "01 02 03 04 XX XX"));
					// The circuit writes 77 at 1 and 55 at 5.
					for (const [address, data] of [[1, 0x77], [5, 0x55]]) {
						run.set({ "A[3..0]": address, "D[7..0]": data });
						run.go(1e-6);
						run.set({ nWE: 0 });
						run.go(1e-6);
						run.set({ nWE: 1 });
						run.go(1e-6);
					}
					checks.push(same(level + ": after two writes", now(), "01 77 03 04 XX 55"));
					run.set({ "A[3..0]": 2 });
					run.go(1e-6);
					run.change(() => part_of(document, "X1").contents = { M: "0: 01 02 AA 04 BB" });
					run.go(1e-12);
					checks.push(same(level + ": its output, at once, and what changed", run.value("Q[7..0]") + ", " + list_of(run.written), "0xAA, 2 4"));
					run.go(1e-6);
					checks.push(same(level + ": new contents, words 2 and 4", now(), "01 77 AA 04 BB 55"));
					run.poke(2, 0x3C);
					run.go(1e-6);
					checks.push(same(level + ": a word by hand", now() + ' ' + run.value("Q[7..0]"), "01 77 3C 04 BB 55 0x3C"));
					run.poke(2, null);
					run.go(1e-6);
					checks.push(same(level + ": and one that nobody knows", now() + ' ' + run.value("Q[7..0]"), "01 77 XX 04 BB 55 0xXX"));
					run.change(() => delete part_of(document, "X1").contents);
					run.go(1e-6);
					checks.push(same(level + ": without contents", now(), "XX XX XX XX XX 55"));
				}
				return checks;
			}
		},
		{
			id: "memories_access",
			group: "Memories",
			title: "The reads and writes that it tells of",
			about: "A memory whose outputs take 100 ns to follow its address. Every address that stood longer than that was read, one that stood for 30 ns was not, and the one that stands now is being read. A write is told of with its address, also one that leaves the word as it was. A memory that is read at a clock's edge tells of that edge's address alone. All of it is the same however the run is cut into requests.",
			run: () => {
				const checks = [];
				const project = circuit.empty();
				const type = add_ram(project, "ram", 8);
				for (const slice of [Infinity, 70e-9]) {
					const document = bench(type, JSON.parse(JSON.stringify(project)));
					part_of(document, "X1").contents = { M: "0: 00 11 22 33 44 55 66 77" };
					const run = session(document, "X1.M", 2e-9);
					const name = slice === Infinity ? "In one: " : "In pieces: ";
					const told = (seconds) => {
						run.go(seconds, slice);
						return "read " + list_of(run.read) + ", written " + list_of(run.written) + ", reading " + list_of(run.live.reading);
					};
					checks.push(same(name + "the answer has every word", run.answer.memory[0].whole + ' ' + run.answer.memory[0].values.length, "true 16"));
					checks.push(same(name + "from the start", told(1e-6), "read 0, written , reading 0"));
					run.set({ "A[3..0]": 3 });
					run.go(30e-9, slice);
					const early = list_of(run.read);
					run.set({ "A[3..0]": 5 });
					checks.push(same(name + "3 for 30 ns, then 5", "read " + early + ", then " + told(1e-6), "read 0, then read 5, written , reading 5"));
					run.set({ "A[3..0]": 9, "D[7..0]": 0x99 });
					run.go(1e-6, slice);
					run.set({ nWE: 0 });
					checks.push(same(name + "99 written at 9", told(1e-6) + ' ' + run.live.text(9, 2), "read 9, written 9, reading 9 99"));
					run.set({ nWE: 1 });
					run.go(1e-6, slice);
					run.set({ nWE: 0 });
					checks.push(same(name + "the same once more", told(1e-6), "read 9, written 9, reading 9"));
				}
				// One that takes its word at the clock's edge.
				const other = circuit.empty();
				const clocked = add_ram(other, "clocked", 8, "memory M[16][7..0]\nregister word[7..0]\non rising nWE: word = M[A]\nQ = word\ndelay nWE to Q: 10 ns");
				const document = bench(clocked, other);
				part_of(document, "X1").contents = { M: "0: 00 11 22 33" };
				const run = session(document, "X1.M");
				run.set({ nWE: 0, "A[3..0]": 1 });
				run.go(1e-6);
				const before = list_of(run.read) + '/' + list_of(run.live.reading);
				run.set({ "A[3..0]": 2 });
				run.go(1e-6);
				run.set({ nWE: 1 });
				run.go(1e-6);
				checks.push(same("At an edge", before + " / " + list_of(run.read) + '/' + list_of(run.live.reading) + ' ' + run.value("Q[7..0]"), "/ / 2/ 0x22"));
				return checks;
			}
		},
		{
			id: "memories_edits",
			group: "Memories",
			title: "An edit goes where the words come from",
			about: "New words for a memory go into the contents of whoever gives it those that it has: the instance, one around it, or the definition on the sheet that is open; where nobody does, to the part on the open sheet, or else the one on the circuit itself. One lane of a memory of two leaves the other lane as it is. Words that are what the memory has by itself leave nothing behind, and taking a part away takes what is said of it away.",
			run: () => {
				const checks = [];
				const { project, box } = nested();
				const document = bench(box, project);
				const outer = part_of(document, "X1");
				let middle = null;
				for (const part of blocks.find(document, "box").parts)
					if (blocks.is(part)) middle = part;
				const inner = [];
				for (const part of blocks.find(document, "wide").parts)
					if (blocks.is(part)) inner.push(part);
				const all = () => {
					const list = [];
					for (const part of [outer, middle, inner[0], inner[1]]) list.push(part.contents ? JSON.stringify(part.contents) : '-');
					return list.join(' ');
				};
				const words = (list) => given_words(list, 16);
				memories.write(document, '', "X1.X1.M", words([0x12, 0x34]));
				checks.push(same("Given by nobody, from the circuit", all(), `{"X1.M":"00: 12 34"} - - -`));
				memories.write(document, "X1", "X1.X1.M", words([0x56]));
				checks.push(same("With the box open: where it is given already", all(), `{"X1.M":"00: 56"} - - -`));
				memories.write(document, '', "X1.X1.X2.M", words([0xA, 0xB]));
				checks.push(same("One lane of it", all(), `{"X1.M":"00: 5A 0B"} - - -`));
				delete outer.contents;
				memories.write(document, "X1", "X1.X1.M", words([0x78]));
				checks.push(same("Given by nobody, with the box open", all(), `- {"M":"00: 78"} - -`));
				memories.write(document, "X1", "X1.X1.M", words([]));
				checks.push(same("Nothing known any more", all(), "- - - -"));
				memories.write(document, "X1.X1", "X1.X1.X2.M", words([3]));
				checks.push(same("With the memory of 8 bits open", all(), `- - - {"M":"00: 3"}`));
				memories.write_together(document, '', ["X1.X1.X1.M", "X1.X1.X2.M"], words([0x91, 0x82]));
				checks.push(same("Two memories side by side", all(), `{"X1.X1.M":"00: 9 8"} - - {"M":"00: 1 2"}`));
				checks.push(same("What they hold together", shown(memories.held_together(document, ["X1.X1.X1.M", "X1.X1.X2.M"]), 0, 3), "91 82 ?"));
				// An outer word of nothing must stay said, or the inner one would show.
				outer.contents = { "X1.M": "0: 12" };
				middle.contents = { M: "0: 99" };
				memories.write(document, '', "X1.X1.M", words([]));
				checks.push(same("Cleared over one inside that gives some", all().split(' ')[0] + ' ' + shown(memories.held(document, "X1.X1.M"), 0, 1), `{"X1.M":""} ?`));
				outer.contents = { "X1.M": "0: 12", "X1.X2.M": "0: 3" };
				const sheet = blocks.find(document, "box");
				sheet.parts.splice(sheet.parts.indexOf(middle), 1);
				blocks.prune(document);
				checks.push(same("After the part is gone", String(outer.contents), "undefined"));
				return checks;
			}
		},
		{
			id: "memories_own",
			group: "Memories",
			title: "Words for one of two memories that are the same",
			about: "Two boxes with a memory each, one block. Words that are written into the memory of the first change nothing in the second: from the circuit they are the instance's, and with the box open, or where the words that it has are given in there, they go into the box, which is the first one's alone from then on.",
			run: () => {
				const checks = [];
				const { project, box } = nested();
				const document = bench(box, project);
				document.parts.push(parts.create(box, 200, 0, document.parts));
				const both = () => {
					const list = [];
					for (const id of ["X1", "X2"]) list.push(id + ' ' + shown(memories.held(document, id + ".X1.M"), 0, 2));
					return list.join(", ");
				};
				const one = () => blocks.at(document, "X1") === blocks.at(document, "X2");
				memories.write(document, '', "X1.X1.M", given_words([0x12, 0x34], 16));
				checks.push(same("Written from the circuit", both(), "X1 12 34, X2 ? ?"), same("The boxes are one block still", one(), true));
				delete part_of(document, "X1").contents;
				memories.write(document, "X1", "X1.X1.M", given_words([0x56, 0x78], 16));
				checks.push(same("With the first box open", both(), "X1 56 78, X2 ? ?"), same("One block", one(), false));
				// Both as the first one is now.
				part_of(document, "X2").type = part_of(document, "X1").type;
				checks.push(same("Both with that", both(), "X1 56 78, X2 56 78"));
				memories.write(document, '', "X2.X1.M", given_words([0x9A, 0xBC], 16));
				checks.push(same("Written in the second, from the circuit, where the box gives them", both(), "X1 56 78, X2 9A BC"), same("One block then", one(), false), same("What the instances give", String(part_of(document, "X1").contents) + ", " + part_of(document, "X2").contents, "undefined, undefined"));
				blocks.bind([]);
				return checks;
			}
		},
		{
			id: "memories_files",
			group: "Memories",
			title: "Contents in a circuit's file",
			about: "A circuit whose instances give their memories words, with a memory of two lanes, a microcode and a program: saved and opened again, the same. Contents given as a list of numbers are taken from address 0 on; a memory that is not there, a word that cannot be read and lanes that do not fit are left out, and each is said. A file of version 7 opens without a note and without contents. Duplicated, cut and pasted parts keep theirs.",
			run: () => {
				const checks = [];
				const { project, box } = nested();
				const document = bench(box, project);
				part_of(document, "X1").contents = { "X1.M": "00: 12 34\n08: 56" };
				document.computer = { microcode: { text: "signals: A_IN\n", memory: ["X1.X1.X1.M", "X1.X1.X2.M"] }, program: { text: "LDA 1", memory: ["X1.X1.M"] } };
				const open = (data) => circuit.read(JSON.parse(JSON.stringify(data)));
				const again = open(document);
				checks.push(same("Saved and opened", JSON.stringify(again.document) === JSON.stringify(document) ? "the same" : "different", "the same"), same("Its notes", again.notes.join(' '), ''));
				const damaged = (change) => {
					const copy = JSON.parse(JSON.stringify(document));
					change(copy, part_of(copy, "X1"));
					return open(copy);
				};
				const list = damaged((copy, part) => part.contents = { "X1.M": [1, 2, 300, 4] });
				checks.push(same("A list of numbers", JSON.stringify(part_of(list.document, "X1").contents), `{"X1.M":"00: 01 02\\n03: 04"}`), says("Its note", list.notes.join(' '), "a list of numbers, as words from address 0"), says("Its word that is too large", list.notes.join(' '), "Some words of these memories could not be read and were left out: X1 X1.M (Line 1: 12C does not fit into 8 bits)."));
				const lost = damaged((copy, part) => part.contents = { "X1.N": "0: 1", M: "0: 2", "X1.M": "0: 03" });
				checks.push(same("Memories that are not there", JSON.stringify(part_of(lost.document, "X1").contents), `{"X1.M":"00: 03"}`), says("Their note", lost.notes.join(' '), "X1 contents X1.N, X1 contents M"));
				const lanes = damaged((copy) => blocks.find(copy, "wide").memories = { M: ["X1.M"], N: ["X1.M", "X7.M"], P: ["X2.M", "X1.M"] });
				checks.push(same("Lanes that do not fit", JSON.stringify(blocks.find(lanes.document, "wide").memories), `{"P":["X2.M","X1.M"]}`), says("Their note", lanes.notes.join(' '), "RAM 8 memories M, RAM 8 memories N"));
				const elsewhere = damaged((copy) => copy.computer.program.memory = ["X1.X1.M", "R1.M"]);
				checks.push(same("A program for a memory that is not there", JSON.stringify(elsewhere.document.computer.program.memory), `["X1.X1.M"]`), says("Its note", elsewhere.notes.join(' '), "computer program memory R1.M"));
				const long = damaged((copy) => copy.computer.program.text = 'x'.repeat(30000));
				checks.push(same("A program that is too long", long.document.computer.program.text.length, 20000), says("Its note", long.notes.join(' '), "the computer's program"));
				const old = damaged((copy, part) => {
					copy.version = 7;
					delete part.contents;
					delete copy.computer;
					delete blocks.find(copy, "wide").memories;
				});
				checks.push(same("A file of version 7", old.notes.join(' ') + old.document.version + String(old.document.computer), circuit.version + "null"));
				// Undo and the clipboard copy a part as JSON does; the clipboard's text has it too.
				const clipboard = lookup("Clipboard");
				const text = clipboard.text(clipboard.take(document, new Set(["X1"])));
				checks.push(says("In the clipboard's text", text.replace(/\s+/g, ' '), `"X1.M": "00: 12 34\\n08: 56"`));
				return checks;
			}
		},
		{
			id: "memories_written",
			group: "Memories",
			title: "A file whose texts write the memories",
			about: "A file that has a microcode and a program, each marked to be written: opened, their words are in the memories, as if Write into memory had been pressed, and the mark is gone. A text with a mistake writes nothing, and the note has its line; one without a memory says that. Without the mark a text changes no memory.",
			run: () => {
				const checks = [];
				const computer = lookup("Computer");
				const made = lookup("ComputerCircuits").blocks("add");
				// The circuit as someone writes it who has not worked out any word.
				const opened = (change) => {
					const copy = JSON.parse(JSON.stringify(made));
					delete part_of(copy, "MEMORY").contents;
					delete part_of(copy, "CONTROL").contents;
					change(copy.computer);
					const { document, notes } = circuit.read(copy);
					blocks.bind(document.blocks);
					return { document: document, notes: notes.join(' ') };
				};
				const program = (document) => shown(memories.held(document, "MEMORY.M"), 0, 7);
				const both = opened(({ microcode, program }) => {
					microcode.write = true;
					program.write = true;
				});
				checks.push(same("The program", program(both.document), "14 25 E0 F0 1C E ?"));
				checks.push(same("The microcode", equal(memories.held(both.document, "CONTROL.M"), memories.held(made, "CONTROL.M")), "the same"));
				checks.push(same("Its notes, and the mark", both.notes + String(both.document.computer.program.write), "undefined"));
				const without = opened(() => {});
				checks.push(same("Without the mark", program(without.document), "? ? ? ? ? ? ?"));
				const wrong = opened(({ program }) => Object.assign(program, { text: "LDA 4\nADD five\n", write: true }));
				checks.push(same("With a mistake", program(wrong.document), "? ? ? ? ? ? ?"), says("Its note", wrong.notes, "Line 2: "));
				const nowhere = opened(({ program }) => Object.assign(program, { memory: [], write: true }));
				checks.push(says("Without a memory", nowhere.notes, "It names no memory for it"));
				checks.push(same("What it was given for", String(computer.given(both.document, "program").memory), "MEMORY.M"));
				return checks;
			}
		},
		{
			id: "memories_blocks",
			group: "Memories",
			title: "A memory that goes into a block",
			about: "Parts of a circuit with a program are made a block (Blocks.make): the program still goes into its memory there, and the netlist's memories start with the same words. Then parts of a definition are: what its instances give to parts inside, a resistance and a memory's words, they give them to where they are now, and so does a definition that makes one memory of two.",
			run: () => {
				const checks = [];
				const words_of = (document) => {
					const list = [];
					for (const { contents } of circuit.compile(document).netlist.logic.parts)
						if (contents) list.push(JSON.stringify(contents));
					return list.sort().join('\n');
				};
				const document = lookup("ComputerCircuits").blocks("add");
				blocks.bind(document.blocks);
				const before = words_of(document);
				const { part } = blocks.make(document, blocks.sheet(document, ''), '', new Set(["MEMORY"]));
				checks.push(same("Where the program goes", document.computer.program.memory.join(' '), part.id + ".MEMORY.M"));
				checks.push(same("What the memories start with", words_of(document) === before ? "the same" : "something else", "the same"));
				// A program that is written now goes there.
				lookup("Computer").give(document, "program", { text: "LDI 9\n", memory: document.computer.program.memory });
				checks.push(same("Written again", String(lookup("Computer").write(document, "program")) + ' ' + shown(memories.held(document, part.id + ".MEMORY.M"), 0, 2), "null 59 25"));

				const { project, box } = nested();
				const definition = blocks.find(project, "box");
				const resistor = parts.create("resistor", 400, 400, definition.parts);
				definition.parts.push(resistor);
				const outside = bench(box, project);
				const outer = part_of(outside, "X1");
				Object.assign(outer, { contents: { "X1.M": "00: 12 34" }, overrides: { [resistor.id + ".resistance"]: 2200 } });
				const words = words_of(outside);
				const made = blocks.make(outside, blocks.sheet(outside, "X1"), "X1", new Set(["X1", resistor.id]));
				checks.push(same("What the instance gives", JSON.stringify([outer.contents, outer.overrides]), JSON.stringify([{ [made.part.id + ".X1.M"]: "00: 12 34" }, { [made.part.id + '.' + resistor.id + ".resistance"]: 2200 }])));
				blocks.prune(outside);
				checks.push(same("Nothing of it is lost", Object.keys(outer.contents || {}).length + Object.keys(outer.overrides || {}).length, 2));
				checks.push(same("What its memory starts with", words_of(outside) === words ? "the same" : "something else", "the same"));
				const again = blocks.make(outside, blocks.sheet(outside, "X1." + made.part.id + ".X1"), "X1." + made.part.id + ".X1", new Set(["X2"]));
				checks.push(same("A definition with two lanes", JSON.stringify(blocks.find(outside, "wide").memories), JSON.stringify({ M: ["X1.M", again.part.id + ".X2.M"] })));
				return checks;
			}
		},
		{
			id: "memories_words",
			group: "Memories",
			title: "What the page calls a memory, and what a file is",
			about: "A memory's size in words; its name, the instance's alone where it has only one; whether one is gone, which one of a block whose text cannot be read at the moment is not. A file's form by its name and by what is in it: a name that says Intel HEX with bytes that are no text is told of, and a text that starts with a colon is read as Intel HEX whatever its name.",
			run: () => {
				const checks = [];
				checks.push(same("Sizes", memories.size_text({ words: 2048, width: 8 }) + ", " + memories.size_text({ words: 1, width: 1 }), "2,048 words of 8 bits, 1 word of 1 bit"));
				const { project, box } = nested();
				const document = bench(box, project);
				const two = add_ram(project, "two", 4, "memory M[16][3..0]\nmemory N[4][3..0]\nif !nWE: M[A] = D\nif !nWE: N[A[1..0]] = D\nQ = M[A] ^ N[A[1..0]]");
				document.parts.push(parts.create(two, 400, 0, document.parts));
				checks.push(same("Names", memories.name(document, "X1.X1.X2.M") + ", " + memories.name(document, "X2.N"), "X1.X1.X2, N of X2"));
				const gone = () => [memories.gone(document, document.parts, "X1.X1.M"), memories.gone(document, document.parts, "X1.X1.N"), memories.gone(document, document.parts, "X7.M")].join(' ');
				checks.push(same("Gone", gone(), "false true true"));
				const half = blocks.find(document, "half");
				const text = half.behavior;
				half.behavior = "memory M[16\n";
				blocks.bind(document.blocks);
				checks.push(same("While its text has a mistake", String(memories.gone(document, document.parts, "X1.X1.X2.M")), "false"));
				half.behavior = text;
				blocks.bind(document.blocks);

				const shape = { words: 16, width: 8, start: null };
				const hex = files.to_hex(shape, given_words([1, 2, 3], 16));
				const bytes = (text_of) => Uint8Array.from(Buffer.from(text_of, "latin1"));
				const kinds = [];
				for (const [name, data] of [["a.hex", hex], ["a.bin", hex], ['', hex], ["a.bin", "\x01\x02\x03"], ["a.HEX", "\x01\x02\x03"], ["a.txt", "abc"]]) {
					const read = files.read(shape, bytes(data), name);
					kinds.push(read.problem ? "problem" : read.form + ' ' + shown(read, 0, 3));
				}
				checks.push(same("Files", kinds.join(", "), "hex 1 2 3, hex 1 2 3, hex 1 2 3, bin 1 2 3, problem, bin 61 62 63"));
				checks.push(says("What is said", files.read(shape, bytes("\x01\x02"), "a.hex").problem, "Its name says Intel HEX"));
				return checks;
			}
		},
		{
			id: "memories_example",
			group: "Memories",
			title: "The example: digits in an EEPROM",
			about: "The example of the 28C16 runs for 8.2 seconds: after each of its clock's edges the word at the counter's address lights the segments of the next hexadecimal digit, from 0 to F and 0 again. Its description says what is at address 3.",
			run: () => {
				const checks = [];
				const { document, words } = example("eeprom");
				const run = session(document, "X2.M", 1e-3);
				const seen = [];
				for (let count = 0; count < 17; count++) {
					run.go(count ? 0.5 : 0.2);
					const [word] = run.live.reading;
					seen.push(run.live.text(word, 2));
				}
				checks.push(same("The words at its outputs", seen.join(' '), "3F 06 5B 4F 66 6D 7D 07 7F 6F 77 7C 39 5E 79 71 3F"));
				checks.push(says("What the description says", words, "at address 3 is " + seen[3]));
				checks.push(same("Warnings", String(run.warnings.length), '0'));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests };
