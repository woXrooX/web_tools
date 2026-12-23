/*
	circuit_simulator: makes JavaScript/LevelChecks.js, the checks that the tool's own blocks come with (roadmap step 6.7): each of their
	levels against the circuit that is drawn in the block: node Reference/make_level_checks.js [id ...]. The blocks are the library's, and those
	that an example has of its own and runs at a level, whose id is the example's and the block's. Run it again when a
	block of the library or such an example changed, or anything that its levels run from: a transistor's model, SwitchTables.js, GateTables.js, the engines. Make those
	tables first. Tests/levels.js makes the shortest of the checks again and compares them.

	With ids it makes only those blocks' checks and keeps the others' as they are.
*/
const fs = require("fs");
const path = require("path");
const { load, engine_files, circuit_files } = require("../Tests/load.js");

const lookup = load(engine_files.concat(circuit_files));
const [Circuit, Blocks, Levels, LevelChecks] = [lookup("Circuit"), lookup("Blocks"), lookup("Levels"), lookup("LevelChecks")];

const only = process.argv.slice(2);
const lines = [];
let failed = false;
const make = (id, project, type, block, keys) => {
	let checks = {};
	if (only.length && !only.includes(id)) checks = LevelChecks.checks[id] || {};
	else {
		for (const { key, label, problem } of Levels.of(project, block)) {
			if (!keys.has(key) || (key === "behavior" && !Levels.is_drawn(project, block))) continue;
			if (problem) {
				console.log(block.name + ", " + label + ": none. " + problem);
				continue;
			}
			const start = performance.now();
			const answer = Levels.finish(Levels.check(project, type, key));
			if (!answer.problem) checks[key] = answer.check;
			if (answer.problem || !answer.check.passed) failed = true;
			console.log(block.name + ", " + label + ": " + (answer.problem || Levels.text(answer.check, { below: Levels.drawn_label(project, block) })) + " (" + Math.round(performance.now() - start) + " ms)");
		}
	}
	if (Object.keys(checks).length) lines.push("\t\t" + JSON.stringify(id) + ": " + JSON.stringify(checks));
};
for (const type of Blocks.library_types()) {
	const block = Blocks.library(type);
	make(block.id, Circuit.empty(), type, block, new Set(Circuit.levels));
}
for (const example of Circuit.examples) {
	const document = example.build();
	Blocks.bind(document.blocks);
	// The levels that its own blocks run at, by the block; those of the library have theirs already.
	const levels = new Map();
	for (const { parts } of [document, ...document.blocks]) {
		for (const part of parts) {
			const block = Blocks.of(document, part);
			if (!block || !part.level || Blocks.library(Blocks.library_prefix + block.id)) continue;
			if (!levels.has(block)) levels.set(block, new Set());
			levels.get(block).add(part.level);
		}
	}
	for (const [block, keys] of levels) make(example.id + ' ' + block.id, document, Blocks.type_of(block.id), block, keys);
}

const text = `/*
	circuit_simulator: the checks that the tool's own blocks come with (roadmap step 6.7), each level against the circuit drawn in the block,
	by the block's id in the library, as Levels.js describes a block's checks. Written by Reference/make_level_checks.js, which makes them
	with Levels.js: do not edit it by hand.
*/
class LevelChecks {
	/////////////////////////// Static

	/////////// Variables

	static checks = {
${lines.join(",\n")}
	};
}
`;
fs.writeFileSync(path.join(__dirname, "../JavaScript/LevelChecks.js"), text);
if (failed) process.exitCode = 1;
