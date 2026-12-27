/*
	circuit_simulator: a circuit as a link (roadmap step 9.4), without the DOM. All of it is in the address itself, after the #, which browsers do not send to a server: nothing is stored anywhere, and whoever
	opens the link has a copy of their own.

	After the # stands circuit=1. and then the circuit's file (Circuit.file) as JSON, compressed in zlib's format (RFC 1950), whose checksum tells a link that was cut or changed from a whole one, and written in
	base64url (RFC 4648), whose letters programs pass on as they are. The 1 is the version of this form; the file in it has its own. Where the views were is left out, so that a circuit fits the screen that it opens
	on. A script in it is a text like its notes: it runs only when its button is pressed.
	The page with ?embed shows the circuit of its address, to run and to look at (App.js, viewing); frame gives the element that puts it into another page.
	A browser without CompressionStream (before Chrome 80, Safari 16.4 and Firefox 113) can neither make nor open a link, and says so.
	Tests/links.js tests it.
*/
class Links {
	/////////////////////////// Static

	/////////// Variables

	// From how many letters on the page says that some programs cut a link that long.
	static long = 2000;
	// How many bytes a link may unpack to, some 30 times the largest example: a short link can be made to unpack to a thousand times its size.
	static most = 8000000;

	static #version = '1';
	static #form = /^#circuit(?:=|%3D)(\d+)\.([\w-]*)/i;


	/////////// APIs

	// Whether the part of an address from the # on is a circuit, whole or not.
	static has(hash) {
		return /^#circuit(?:=|%3D)/i.test(hash);
	}

	// A circuit as the part of an address from the # on.
	static async hash(name, project) {
		if (typeof CompressionStream !== "function") throw new Error("This browser is too old to make a link: it has no CompressionStream. Save makes a file that you can send.");
		const file = JSON.parse(Circuit.file(name, project));
		for (const item of [file, ...file.blocks]) item.view = null;
		file.bench_view = null;
		const packed = await this.#through(new CompressionStream("deflate"), new TextEncoder().encode(JSON.stringify(file)), Infinity);
		return "#circuit=" + this.#version + '.' + this.#letters(packed);
	}

	// The circuit in such a part of an address, { name, circuit }: circuit as it stands in a file, for Circuit.read. An error says why there is none.
	static async read(hash) {
		const [, version, letters] = this.#form.exec(hash) || [];
		if (version !== undefined && version !== this.#version) throw new Error("The link is from a newer version of this tool. Reload the page and open it again.");
		if (typeof DecompressionStream !== "function") throw new Error("This browser is too old to open the link: it has no DecompressionStream.");
		let text = null;
		try {
			const unpacked = await this.#through(new DecompressionStream("deflate"), this.#bytes(letters || ''), this.most);
			if (unpacked !== null) text = new TextDecoder("utf-8", { fatal: true }).decode(unpacked);
		}
		catch (error) {
			throw new Error("The link is not whole: a part of it was cut off or changed on the way. Copy it again, all of it.");
		}
		if (text === null) throw new Error("What is in the link is larger than any circuit.");
		let circuit = null;
		try {
			circuit = JSON.parse(text);
		}
		catch (error) {}
		if (!Circuit.recognized(circuit)) throw new Error("There is no circuit in the link.");
		return { name: typeof circuit.name === "string" && circuit.name.trim() ? circuit.name.trim() : "Circuit from a link", circuit: circuit };
	}

	// The whole link. page: the address of the tool's page as it is open. viewing: for the page that only shows the circuit.
	static address(page, hash, viewing = false) {
		const url = new URL(page);
		url.search = viewing ? "?embed" : '';
		url.hash = '';
		return url.href + hash;
	}

	// The element that shows the circuit in another page, as HTML. plots: whether its scope or its sweep opens with it, which then need their room too.
	static frame(page, hash, name, plots = false) {
		const title = name.replaceAll('&', "&amp;").replaceAll('"', "&quot;").replaceAll('<', "&lt;").replaceAll('>', "&gt;");
		return `<iframe src="` + this.address(page, hash, true) + `" title="` + title + `" width="100%" height="` + (plots ? 640 : 480) + `" loading="lazy" style="border: 0"></iframe>`;
	}


	/////////// Helpers

	// What comes out of a stream that compresses or decompresses; null once that is more than most bytes.
	static async #through(stream, bytes, most) {
		const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
		const pieces = [];
		let size = 0;
		for (let turn = await reader.read(); !turn.done; turn = await reader.read()) {
			size += turn.value.length;
			if (size > most) {
				reader.cancel().catch(() => {});
				return null;
			}
			pieces.push(turn.value);
		}
		const all = new Uint8Array(size);
		let at = 0;
		for (const piece of pieces) {
			all.set(piece, at);
			at += piece.length;
		}
		return all;
	}

	static #letters(bytes) {
		let text = '';
		for (let start = 0; start < bytes.length; start += 32768) text += String.fromCharCode(...bytes.subarray(start, start + 32768));
		return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
	}

	static #bytes(letters) {
		const text = atob(letters.replaceAll('-', '+').replaceAll('_', '/'));
		const bytes = new Uint8Array(text.length);
		for (let index = 0; index < text.length; index++) bytes[index] = text.charCodeAt(index);
		return bytes;
	}
}
