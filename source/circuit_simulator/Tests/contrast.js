/*
	circuit_simulator: tests of how well what the page shows stands out (roadmap step 9.7), run by run.js in Node.

	WCAG 2.2 asks for 4.5 to 1 between a text and what it is on (success criterion 1.4.3), and for 3 to 1 of an icon, of what tells a control or its state, and of the parts of a drawing that say something (1.4.11).
	The colours are read from the site's style sheet, which every tool shares, and the rules from the page's own style, so a change of either is measured here again. What the boards draw is measured in pictures.js, which has a
	canvas for that, on every example.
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

// The colours and fonts of the site by their names, from styles/core.css.
function read_tokens() {
	const tokens = {};
	for (const [, name, value] of file_system.readFileSync(path.join(__dirname, "..", "..", "..", "styles", "core.css"), "utf8").matchAll(/^\s*--(\w+):\s*([^;]+);/gm)) tokens[name] = value;
	return tokens;
}

// The rules of the page's own style: [{ selectors, values: Map(property -> value) }].
function read_rules() {
	const page = file_system.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
	const style = page.slice(page.indexOf("<style>") + 7, page.indexOf("</style>")).replace(/\/\*[^]*?\*\//g, '');
	const rules = [];
	for (const [, names, body] of style.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
		const values = new Map();
		for (const item of body.split(';')) {
			const colon = item.indexOf(':');
			if (colon > 0) values.set(item.slice(0, colon).trim(), item.slice(colon + 1).replace(/\s+/g, ' ').trim());
		}
		const selectors = [];
		for (const name of names.split(',')) selectors.push(name.replace(/\s+/g, ' ').trim());
		rules.push({ selectors: selectors, values: values });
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
				for (const [label, names, on, share, limit] of [["A text", words, grounds, 0, 4.5], ["A text on what is picked", ["ink", "ink_soft"], grounds, wash, 4.5], ["A mark", marks, ["well", "page", "surface"], 0, 3], ["The line that tells what is picked", ["accent"], grounds, wash, 3]]) {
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
			title: "The page's own style",
			about: "Read rule by rule: every colour in it is one of the site's, a text is in none that is too faint, and what is pressed, picked or open is told by a line in white, not by the shade of its ground alone, which is 1.4 to 1.",
			run: () => {
				const checks = [];
				const rules = read_rules();
				// What may be in the faint grey, as it is no text: icons that stand beside a text, which says what they do.
				const icons = [".menu_row .glyph", ".panel button.info", ".fold summary .glyph", ".scope_box button.info", ".sweep_facts button.info", ".gate_box button.info"];
				// On white paper it is 5.96 to 1.
				const paper = ["#paper th"];
				const known = new Set(words.concat(["accent", "page", "well", "trace"]));
				const [strange, faint, filled, unlined] = [[], [], [], []];
				let texts = 0;
				const lined = new Set();
				for (const { selectors, values } of rules)
					if (/var\(--accent\)/.test(values.get("box-shadow") || '')) for (const selector of selectors) lined.add(selector);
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
						if (/^(border|background|fill|stroke|outline|box-shadow)/.test(name) && /#[0-9a-f]{3,8}\b/i.test(value)) strange.push(selectors[0] + ": " + name + ' ' + value);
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
				checks.push(same("Picked, and told by the shade alone", unlined.join("; ") || "none", "none"));
				return checks;
			}
		}
	];
}

module.exports = { tests: tests, contrast: contrast, channels_of: channels_of, mixed: mixed, read_tokens: read_tokens };
