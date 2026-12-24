/*
	circuit_simulator: files of what is in a memory (roadmap step 7.3), without the DOM: a .bin, its bytes one after the other from address 0 on, and an Intel HEX file, as EEPROM
	programmers take them. Tests/memories.js tests it.

	Bytes. A word of up to 8 bits is one byte, one of up to 16 two and any wider one four, the lowest byte first, as an EEPROM programmer puts them into two chips side by side. So the
	address of a word in the file is its own times that. A memory of 4 bits has them in the lower half of each byte.

	Intel HEX. Source: Intel, Hexadecimal Object File Format Specification, Revision A, January 6, 1988 (a copy: https://forums.parallax.com/uploads/attachments/50666/94054.pdf).
	A line is a record: a colon, the number of its data bytes, a load offset of two bytes, its type, the data and a checksum, each byte as two hexadecimal digits. The checksum makes the sum
	of all the record's bytes 0, of which only the lowest eight bits count.
	- 00, data. Its bytes lie from the base plus its offset on: with a segment's base the offset runs over from FFFF to 0000 within the segment, with a linear one the address goes on.
	- 01, the end of the file.
	- 02, a segment's base: bits 4 to 19 of it; 04, a linear one: bits 16 to 31. Each holds for the data after it.
	- 03 and 05, where a processor starts: they say nothing of what is in the memory.
	What is written here has records of 16 bytes, and one of type 04 wherever the upper half of the address changes. A word that nobody knows is left out of it; a .bin has 0 there, which is all
	that it can say.
*/
class HexFiles {
	/////////////////////////// Static

	/////////// Variables

	// How many bytes a file can have: a HEX file of the largest memory that a behavior can have needs less than a fifth of it.
	static file_limit = 4000000;

	// How many bytes a record has.
	static #record = 16;

	// The names' endings of Intel HEX files.
	static #endings = /\.(hex|ihx|ihex|h86|mcs|a43)$/i;


	/////////// APIs

	/*
		A file's bytes as the words of a memory of a shape: { form, values, known }, form "hex" or "bin", or { problem }. It is Intel HEX where it is text that begins with a colon, as every record does, or
		where its name says so; anything else is a .bin.
	*/
	static read(shape, bytes, name = '') {
		if (bytes.length > this.file_limit) return { problem: "It has " + bytes.length + " bytes, more than any memory here holds." };
		let text = '';
		for (const byte of bytes) {
			if (byte !== 9 && byte !== 10 && byte !== 13 && (byte < 32 || byte > 126)) break;
			text += String.fromCharCode(byte);
		}
		const plain = text.length === bytes.length;
		const named = this.#endings.test(name);
		if (named && !plain) return { problem: "Its name says Intel HEX, and it has bytes that are no text." };
		if (named || (plain && text.trim().startsWith(':'))) return Object.assign({ form: "hex" }, this.from_hex(shape, text));
		return Object.assign({ form: "bin" }, this.from_bin(shape, bytes));
	}

	// How many bytes a word has.
	static bytes(width) {
		return width <= 8 ? 1 : width <= 16 ? 2 : 4;
	}

	// The words of a memory of a shape (Memories.js) as the bytes of a .bin: a Uint8Array.
	static to_bin({ width }, { values, known }) {
		const size = this.bytes(width);
		const bytes = new Uint8Array(values.length * size);
		for (let word = 0; word < values.length; word++)
			for (let byte = 0; byte < size; byte++) bytes[word * size + byte] = known[word] ? values[word] >>> 8 * byte & 255 : 0;
		return bytes;
	}

	// The bytes of a .bin as words from address 0 on: { values, known }, those after its end not known; or { problem }.
	static from_bin(shape, bytes) {
		const placed = new Map();
		// One that is too long is told by its length alone.
		if (bytes.length <= shape.words * this.bytes(shape.width))
			for (const [address, byte] of bytes.entries()) placed.set(address, byte);
		return this.#words(shape, placed, bytes.length);
	}

	// The words as an Intel HEX file's text.
	static to_hex({ width }, { values, known }) {
		const size = this.bytes(width);
		const lines = [];
		let upper = 0;
		let record = [];
		let start = 0;
		const end = () => {
			if (record.length) lines.push(this.#line(start & 0xFFFF, 0, record));
			record = [];
		};
		for (let word = 0; word < values.length; word++) {
			if (!known[word]) {
				end();
				continue;
			}
			for (let byte = 0; byte < size; byte++) {
				const address = word * size + byte;
				if (record.length === this.#record || address % this.#record === 0) end();
				if (!record.length) {
					start = address;
					const high = Math.floor(address / 65536);
					if (high !== upper) lines.push(this.#line(0, 4, [high >> 8, high & 255]));
					upper = high;
				}
				record.push(values[word] >>> 8 * byte & 255);
			}
		}
		end();
		lines.push(this.#line(0, 1, []));
		return lines.join('\n') + '\n';
	}

	/*
		An Intel HEX file's text as words: { values, known }, those that it leaves out not known; or { problem }: a sentence why it cannot be, with the line's number.
	*/
	static from_hex(shape, text) {
		const placed = new Map();
		let base = 0;
		let segment = false;
		let ended = false;
		for (const [index, given] of String(text).split(/\r\n?|\n/).entries()) {
			const line = given.trim();
			if (!line) continue;
			const wrong = (message) => ({ problem: "Line " + (index + 1) + ": " + message });
			if (ended) return wrong("there is something after the record that ends the file.");
			if (line[0] !== ':') return wrong("a record starts with a colon.");
			if (!/^:([0-9a-f]{2})+$/i.test(line)) return wrong("after its colon a record has pairs of hexadecimal digits.");
			const bytes = [];
			for (let place = 1; place < line.length; place += 2) bytes.push(parseInt(line.slice(place, place + 2), 16));
			if (bytes.length < 5 || bytes.length !== bytes[0] + 5) return wrong(bytes.length < 5 ? "the record is cut short." : "the record says that it has " + bytes[0] + " data bytes, and it has " + (bytes.length - 5) + '.');
			let sum = 0;
			for (const byte of bytes) sum += byte;
			if (sum & 255) return wrong("its checksum is " + this.#pair(bytes[bytes.length - 1]) + " and should be " + this.#pair(bytes[bytes.length - 1] - sum & 255) + ": the file is damaged.");
			const [count, high, low, type] = bytes;
			const data = bytes.slice(4, -1);
			const offset = high * 256 + low;
			if (type === 0) {
				for (let byte = 0; byte < count; byte++) placed.set(segment ? base + (offset + byte) % 65536 : (base + offset + byte) % 2 ** 32, data[byte]);
				continue;
			}
			const length = { 1: 0, 2: 2, 3: 4, 4: 2, 5: 4 }[type];
			if (length === undefined) return wrong("there is no record of type " + this.#pair(type) + '.');
			if (count !== length) return wrong("a record of type " + this.#pair(type) + " has " + length + " data bytes.");
			if (type === 1) ended = true;
			if (type === 2 || type === 4) {
				segment = type === 2;
				base = (data[0] * 256 + data[1]) * (segment ? 16 : 65536);
			}
		}
		if (!ended) return { problem: "The record that ends the file, :00000001FF, is missing: it was cut short." };
		let size = 0;
		for (const address of placed.keys()) size = Math.max(size, address + 1);
		return this.#words(shape, placed, size);
	}


	/////////// Helpers

	static #pair(byte) {
		return Memories.hex(byte, 2);
	}

	static #line(offset, type, data) {
		const bytes = [data.length, offset >> 8, offset & 255, type].concat(data);
		let sum = 0;
		let text = ':';
		for (const byte of bytes) {
			sum += byte;
			text += this.#pair(byte);
		}
		return text + this.#pair(-sum & 255);
	}

	// Bytes by their addresses, the last of them before size, as the words of a memory. A word is known when all its bytes are there.
	static #words({ words, width }, placed, size) {
		const each = this.bytes(width);
		if (size > words * each) return { problem: "It has something at address " + this.#address(size - 1) + ", and the memory ends at " + this.#address(words * each - 1) + ": it holds " + words + (words === 1 ? " word" : " words") + " of " + width + (width === 1 ? " bit" : " bits") + (each > 1 ? ", " + each + " bytes each" : '') + '.' };
		const values = new Uint32Array(words);
		const known = new Uint8Array(words);
		for (let word = 0; word * each < size; word++) {
			let value = 0;
			let there = true;
			for (let byte = 0; byte < each; byte++) {
				there = there && placed.has(word * each + byte);
				value += (placed.get(word * each + byte) || 0) * 256 ** byte;
			}
			if (!there) continue;
			if (value >= 2 ** width) return { problem: "The word at address " + this.#address(word) + " is " + this.#address(value) + ", more than " + width + (width === 1 ? " bit holds." : " bits hold.") };
			values[word] = value;
			known[word] = 1;
		}
		return { values: values, known: known };
	}

	static #address(value) {
		return "0x" + value.toString(16).toUpperCase();
	}
}
