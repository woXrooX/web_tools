/*
	circuit_simulator: a text in Markdown as its blocks, without the DOM (roadmap step 9.2): how the page shows the documentation of scripts (ScriptGuide.js) from the very file that is read on GitHub and whose examples are tests. It reads what Scripting.md uses and no more; Tests/scripts.js
	fails where that file has something else.

	A block is { kind: "heading", level, text }, { kind: "paragraph", pieces }, { kind: "list", items }, { kind: "table", head, rows } or { kind: "code", language, text }. An item, and a cell of the head or of a row, is a list of pieces, as a paragraph's: { text, code }, code
	where it stood between backticks. A paragraph and an item are one line each.
*/
class Markdown {
	/////////////////////////// Static

	/////////// APIs

	static read(text) {
		const blocks = [];
		let code = null;
		for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
			const last = blocks[blocks.length - 1] || null;
			if (code) {
				if (line === "```") code = null;
				else code.text += line + '\n';
			}
			else if (line.startsWith("```")) {
				code = { kind: "code", language: line.slice(3), text: '' };
				blocks.push(code);
			}
			else if (/^#+ /.test(line)) blocks.push({ kind: "heading", level: line.indexOf(' '), text: line.slice(line.indexOf(' ') + 1) });
			else if (line.startsWith("- ")) {
				if (last && last.kind === "list" && last.open) last.items.push(this.pieces(line.slice(2)));
				else blocks.push({ kind: "list", items: [this.pieces(line.slice(2))], open: true });
			}
			else if (line.startsWith('|')) {
				if (/^\|[\s|:-]+$/.test(line)) continue;
				if (last && last.kind === "table" && last.open) last.rows.push(this.#cells(line));
				else blocks.push({ kind: "table", head: this.#cells(line), rows: [], open: true });
			}
			else if (line.trim()) blocks.push({ kind: "paragraph", pieces: this.pieces(line) });
			else if (last) last.open = false;
		}
		for (const block of blocks) delete block.open;
		return blocks;
	}

	// A line's text in pieces, what stands between backticks by itself.
	static pieces(text) {
		const pieces = [];
		for (const [place, piece] of text.split('`').entries())
			if (piece) pieces.push({ text: piece, code: place % 2 === 1 });
		return pieces;
	}


	/////////// Helpers

	// A row's cells. A | inside of code would part one, so there is none.
	static #cells(line) {
		const cells = [];
		for (const cell of line.trim().slice(1, -1).split('|')) cells.push(this.pieces(cell.trim()));
		return cells;
	}
}
