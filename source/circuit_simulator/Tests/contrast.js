/*
	circuit_simulator: tests of how well what the page shows stands out (roadmap step 9.7), run by run.js in Node.

	WCAG 2.2 asks for 4.5 to 1 between a text and what it is on (success criterion 1.4.3), and for 3 to 1 of an icon, of what tells a control or its state, and of the parts of a drawing that say something (1.4.11).
	What tells a state has its 3 to 1 only where the device asks for more contrast (prefers-contrast: more): there, what is pressed, picked or open has a white line. Elsewhere it has the shade of its ground alone, as the owner wants it.
	The colours are read from the site's style sheet, which every tool shares, and the rules from the styles of the panes, which every tool with a canvas shares, and from the page's own, so a change of any of them is measured here again. What the boards draw is measured in pictures.js,
	which has a canvas for that, on every example.
*/
const file_system = require("node:fs");
const path = require("node:path");
const draw = require(path.join(__dirname, "draw.js"));

// ---- contrast, as WCAG 2 defines it, of colours as [red, green, blue], 0 to 255 ----

function luminance(channels) {
	let sum = 0;
	for (const [index, weight] of [0.2126, 0.7152, 0.0722].entries()) {
		const share = channels[index] / 255;
		sum += weight * (share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4);
	}
	return sum;
}

function contrast(one, other) {
	const [first, second] = [luminance(one), luminance(other)];
	return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function channels_of(hex) {
	return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

// A colour over another one, by how much of it there is, 0 to 1.
function mixed(color, ground, share) {
	const own = [];
	for (let channel = 0; channel < 3; channel++) own.push(color[channel] * share + ground[channel] * (1 - share));
	return own;
}

// ---- style sheets ----

const read = (...place) => file_system.readFileSync(path.join(__dirname, "..", ...place), "utf8");

// The colours and fonts of the site by their names, from styles/core.css.
function read_tokens() {
	const tokens = {};
	for (const [, name, value] of read("..", "..", "styles", "core.css").matchAll(/^\s*--(\w+):\s*([^;]+);/gm)) tokens[name] = value;
	return tokens;
}

// The rules of the panes' styles and of the page's own, in the order in which they apply: [{ media: the media query that a rule is in, or '', selectors, values: Map(property -> value) }].
function read_rules() {
	const page = read("index.html");
	const style = (read("..", "..", "styles", "panes.css") + page.slice(page.indexOf("<style>") + 7, page.indexOf("</style>"))).replace(/\/\*[^]*?\*\//g, '');
	const rules = [];
	let media = '';
	for (const [, query, names, body] of style.matchAll(/@media ([^{}]*)\{|([^{}]*)\{([^{}]*)\}|\}/g)) {
		// A query begins, or the one before it ends.
		if (names === undefined) {
			media = (query || '').trim();
			continue;
		}
		const values = new Map();
		for (const item of body.split(';')) {
			const colon = item.indexOf(':');
			if (colon > 0) values.set(item.slice(0, colon).trim(), item.slice(colon + 1).replace(/\s+/g, ' ').trim());
		}
		const selectors = [];
		for (const name of names.split(',')) selectors.push(name.replace(/\s+/g, ' ').trim());
		rules.push({ media: media, selectors: selectors, values: values });
	}
	return rules;
}

// The tests, given lookup (load.js) after the engine and circuit files are loaded.
function tests(lookup) {
	const { check, same } = draw.tools(lookup);
	const tokens = read_tokens();
	const grounds = ["well", "page", "surface", "raised"];
	// What a text may be written in, and what only an icon, a mark or a line may.
	const [words, marks] = [["ink", "ink_soft", "ok", "warn", "danger", "voltage_positive", "voltage_negative", "syntax_string", "syntax_number", "syntax_literal"], ["ink_faint"]];
	const wash = Number(/([\d.]+)\)$/.exec(tokens.accent_wash)[1]);
	const token_of = (value) => {
		const found = /^var\(--(\w+)\)$/.exec(value || '');
		return found ? found[1] : null;
	};
	const least = (names, on, share = 0) => {
		let found = { ratio: Infinity, words: '' };
		for (const name of names)
			for (const ground of on) {
				const under = mixed([255, 255, 255], channels_of(tokens[ground]), share);
				const ratio = contrast(channels_of(tokens[name]), under);
				if (ratio < found.ratio) found = { ratio: ratio, words: name + " on " + ground + ", " + ratio.toFixed(2) + " to 1" };
			}
		return found;
	};

	return [
		{
			id: "contrast_colors",
			group: "Contrast",
			title: "The site's colours on its grounds",
			about: "Every colour that a text of the page may have, on each of the four grounds: 4.5 to 1 at least. White and light grey, which the names of buttons have, also where the ground is lighter because the button is pressed or picked. The faint grey is for icons and marks alone: 3 to 1 on the grounds that those stand on.",
			run: () => {
				const checks = [];
				for (const [label, names, on, share, limit] of [["A text", words, grounds, 0, 4.5], ["A text on what is picked", ["ink", "ink_soft"], grounds, wash, 4.5], ["A mark", marks, ["well", "page", "surface"], 0, 3], ["The line on what is picked, where more contrast is asked for", ["accent"], grounds, wash, 3]]) {
					const { ratio, words: said } = least(names, on, share);
					checks.push(check(label + ": the least", ratio >= limit, said, limit + " to 1"));
				}
				checks.push(check("Dark on white, for what is filled", contrast(channels_of(tokens.page), channels_of(tokens.accent)) >= 4.5, contrast(channels_of(tokens.page), channels_of(tokens.accent)).toFixed(2) + " to 1", "4.5 to 1"));
				// The measure itself, by the two pairs that WCAG gives and one of its own examples.
				checks.push(same("Black and white", contrast([0, 0, 0], [255, 255, 255]).toFixed(2), "21.00"), same("White and white", contrast([255, 255, 255], [255, 255, 255]), 1), same("#767676 on white, the lightest grey that passes", contrast([118, 118, 118], [255, 255, 255]).toFixed(2), "4.54"));
				return checks;
			}
		},
		{
			id: "contrast_style",
			group: "Contrast",
			title: "The styles of the panes and of the page",
			about: "Read rule by rule: every colour in it is one of the site's, but for the ring of all hues that stands for any color a block's border can have, and a text is in none that is too faint. What is pressed, picked or open is told by the shade of its ground and has no white line, as the owner wants it. That shade is 1.4 to 1 at most, so where the device asks for more contrast each has a line.",
			run: () => {
				const checks = [];
				const rules = read_rules();
				// What may be in the faint grey, as it is no text: icons that stand beside the text that they are for.
				const icons = [".menu .menu_row .glyph", ".panel button.info", ".panel button.circuit_action", ".fold summary .glyph", ".scope_box button.info", ".sweep_facts button.info", ".gate_box button.info"];
				// On white paper it is 5.96 to 1.
				const paper = ["#paper th"];
				const known = new Set(words.concat(["accent", "page", "well", "trace"]));
				// What shows colors to pick from.
				const hues = [".panel .border_color.any::before"];
				const [strange, faint, filled, unlined, white] = [[], [], [], [], []];
				let texts = 0;
				// What has a white line, or a ring, where more contrast is asked for (its selector without a :not), and what has one elsewhere, which only these may, as they have no shade: the word that a memory gives, and the number that is picked among the equations.
				const lined = new Set();
				const shadeless = [".memory_row > .reading", '.explain_matrix td[aria-selected="true"]'];
				for (const { media, selectors, values } of rules) {
					if (!/inset .*var\(--(accent|ink)\)/.test(values.get("box-shadow") || '')) continue;
					for (const selector of selectors) {
						if (media === "(prefers-contrast: more)") lined.add(selector.replace(/:not\([^)]*\)/g, ''));
						else if (!shadeless.includes(selector)) white.push(selector);
					}
				}
				for (const { selectors, values } of rules) {
					const color = values.get("color");
					if (color) {
						texts++;
						const token = token_of(color);
						if (token === "ink_faint") {
							for (const selector of selectors)
								if (!icons.includes(selector) && !paper.includes(selector)) faint.push(selector);
						}
						else if (!known.has(token) && !["inherit", "currentColor"].includes(color)) strange.push(selectors[0] + ": " + color);
						// Dark letters are only on what is filled with white, or with a colour that they stand out from.
						if (token === "page" || token === "well") {
							const ground = token_of(values.get("background"));
							if (!ground || contrast(channels_of(tokens[token]), channels_of(tokens[ground])) < 4.5) filled.push(selectors[0]);
						}
					}
					for (const [name, value] of values)
						if (/^(border|background|fill|stroke|outline|box-shadow)/.test(name) && /#[0-9a-f]{3,8}\b/i.test(value) && !hues.includes(selectors.join())) strange.push(selectors[0] + ": " + name + ' ' + value);
					if (token_of(values.get("background")) !== "accent_wash") continue;
					for (const selector of selectors) {
						// A row is lined at its first cell; the step of a microcode's row is filled with white, and the memory's button has the rule of every button in a panel.
						const other = { ".microcode_table .current > td": null, ".panel .memory_line button.on": ".panel button.on" }[selector];
						if (other === null || lined.has(other || selector) || lined.has(selector.replace(/> \*$/, "> :first-child"))) continue;
						unlined.push(selector);
					}
				}
				checks.push(check("Rules with a colour for text", texts > 150, texts, "> 150"));
				checks.push(same("Colours that are not the site's", strange.join("; ") || "none", "none"));
				checks.push(same("Text in the faint grey", faint.join("; ") || "none", "none"));
				checks.push(same("Dark text on what is not light", filled.join("; ") || "none", "none"));
				checks.push(same("White lines where nobody asks for more contrast", white.join("; ") || "none", "none"));
				checks.push(same("Picked, and told by the shade alone where more contrast is asked for", unlined.join("; ") || "none", "none"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests, contrast: contrast, channels_of: channels_of, mixed: mixed, read_tokens: read_tokens };
