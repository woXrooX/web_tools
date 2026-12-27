/*
	circuit_simulator: tests of circuits as links (Links.js; roadmap step 9.4), run by run.js in Node: every example goes into a link and comes out of it as it was, what a link that was cut or changed says, and the element that
	shows a circuit in another page.
*/
const zlib = require("node:zlib");

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const [checks_class, circuit, links] = [lookup("LabChecks"), lookup("Circuit"), lookup("Links")];
	const page = "https://example.org/tools/circuit_simulator/index.html";
	const test = (id, title, about, work) => ({ id: id, group: "Links", title: title, about: about, run: async () => {
		const check = new checks_class();
		await work(check);
		return check.results;
	} });

	// A circuit's file without where its views are, as text.
	const plain = (name, document) => {
		const file = JSON.parse(circuit.file(name, document));
		for (const item of [file, ...file.blocks]) item.view = null;
		file.bench_view = null;
		return JSON.stringify(file);
	};
	// What a link's reading is refused with, or "it opens".
	const told = async (hash) => {
		try {
			await links.read(hash);
		}
		catch (error) {
			return error.message;
		}
		return "it opens";
	};
	const packed = (text) => "#circuit=1." + zlib.deflateSync(Buffer.from(text)).toString("base64url");

	return [
		test("links_examples", "Every example through a link", "Each example, saved, goes into a link and out of the address again: the same file to the last letter, but for where its views were, which opens as the same circuit with nothing to repair.", async (check) => {
			const lengths = [];
			for (const { id, name } of circuit.examples) {
				const document = circuit.read(JSON.parse(JSON.stringify(circuit.example(id)))).document;
				document.view = { x: 12.5, y: -3, zoom: 0.75 };
				const hash = await links.hash(name, document);
				const back = await links.read(new URL(links.address(page, hash)).hash);
				const read = circuit.read(back.circuit);
				const whole = back.name === name && JSON.stringify(back.circuit) === plain(name, document) && plain(name, read.document) === plain(name, document) && !read.notes.length && read.document.view === null;
				if (!whole) check.that(name, false);
				lengths.push(hash.length);
			}
			check.equal("Examples", lengths.length, circuit.examples.length);
			check.that("The letters that a link is made of stay as they are in an address", /^#circuit=1\.[\w-]+$/.test(await links.hash('A', circuit.example())));
			check.below("A small circuit's link", lengths[0], links.long);
			check.that("The page says from here on that a link is long", Math.max(...lengths) > links.long);
			const named = Object.assign(circuit.empty(), { script: `console.log("1 < 2 — Ω, 漢字, 🙂");`, notes: [{ id: "T1", x: 0, y: 0, text: "Größe – “äöü”\nzwei" }] });
			const back = await links.read(await links.hash("Schwingkreis Ω 🙂", named));
			check.equal("Any letters", [back.name, back.circuit.script, back.circuit.notes[0].text], ["Schwingkreis Ω 🙂", named.script, named.notes[0].text]);
			check.equal("The circuit itself is as it was", named.view, null);
		}),

		test("links_broken", "Links that were cut or changed", "A link without its end, with a letter changed, of another version, without a circuit in it, and one that unpacks to more than any circuit: each is refused with the reason. What a chat puts after a link, or writes in it for its =, does no harm.", async (check) => {
			const hash = await links.hash("LED", circuit.example());
			const cut = "not whole";
			for (const share of [0.1, 0.5, 0.9, 0.99]) check.that("Its first " + share * 100 + " %", (await told(hash.slice(0, Math.floor(hash.length * share)))).includes(cut));
			let changed = 0;
			for (let at = 20; at < hash.length - 1; at += 7) {
				const letter = hash[at] === 'A' ? 'B' : 'A';
				if ((await told(hash.slice(0, at) + letter + hash.slice(at + 1))).includes(cut)) changed++;
			}
			check.equal("One letter changed, anywhere", changed, Math.ceil((hash.length - 21) / 7));
			check.that("Nothing after its version", (await told("#circuit=1.")).includes(cut));
			check.that("No version", (await told("#circuit=")).includes(cut));
			check.that("A newer version", (await told("#circuit=2.abc")).includes("newer version"));
			check.that("No circuit", (await told(packed("{}"))).includes("no circuit"));
			check.that("No JSON", (await told(packed("circuit"))).includes("no circuit"));
			check.that("No text", (await told("#circuit=1." + zlib.deflateSync(Buffer.from([0xff, 0xfe, 0x80])).toString("base64url"))).includes(cut));
			const bomb = packed(JSON.stringify({ format: circuit.format, version: 8, name: '0'.repeat(50000000) }));
			check.below("50 MB fit into a link of", bomb.length, 100000);
			check.that("It is refused", (await told(bomb)).includes("larger than any circuit"));
			for (const [label, text] of [["A closing bracket after it", hash + ')'], ["A full stop after it", hash + '.'], ["Its = written as %3D", hash.replace('=', "%3D")]]) check.equal(label, await told(text), "it opens");
			check.equal("What is a link's part of an address", [links.has(hash), links.has("#circuit%3D1.a"), links.has("#circuits"), links.has('')], [true, true, false, false]);
			check.equal("A circuit without a name", (await links.read(packed(JSON.stringify(circuit.example())))).name, "Circuit from a link");
		}),

		test("links_addresses", "Addresses and the frame for other pages", "The link is the page's own address without what was in it before; the frame's HTML holds any name, and its address opens the page that only shows the circuit.", async (check) => {
			const hash = await links.hash("LED", circuit.example());
			check.equal("From an address with another circuit in it", links.address(page + "?embed#circuit=1.old", hash), page + hash);
			check.equal("In a folder", links.address("http://127.0.0.1:8000/source/circuit_simulator/", hash), "http://127.0.0.1:8000/source/circuit_simulator/" + hash);
			check.equal("From the disk", links.address("file:///home/me/web_tools/source/circuit_simulator/index.html", hash), "file:///home/me/web_tools/source/circuit_simulator/index.html" + hash);
			check.equal("To look at", links.address(page, hash, true), page + "?embed" + hash);
			const frame = links.frame(page, hash, `R < 1 & "C" > 2`);
			check.equal("The frame", frame, `<iframe src="` + page + "?embed" + hash + `" title="R &lt; 1 &amp; &quot;C&quot; &gt; 2" width="100%" height="480" loading="lazy" style="border: 0"></iframe>`);
			check.equal("Higher for one with a scope", links.frame(page, hash, `R < 1 & "C" > 2`, true), frame.replace("480", "640"));
		})
	];
}

module.exports = { tests: tests };
