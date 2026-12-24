/*
	circuit_simulator: makes JavaScript/LevelChecks.js, the checks that the tool's own blocks come with (roadmap step 6.7): each of their
	levels against the circuit that is drawn in the block: node Reference/make_level_checks.js [id ...]. The blocks are the library's, and those
	that an example has of its own and runs at a level, whose id is the example's and the block's. Run it again when a
	block of the library or such an example changed, or anything that its levels run from: a transistor's model, SwitchTables.js, GateTables.js, the engines. Make those
	tables first. Tests/levels.js makes the shortest of the checks again and compares them.

	With ids it makes only those blocks' checks and keeps the others' as they are. The blocks are checked side by side, one on each of the
	computer's cores.
*/
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Worker, isMainThread, parentPort } = require("worker_threads");
const { load, engine_files, circuit_files } = require("../Tests/load.js");

const lookup = load(engine_files.concat(circuit_files));
const [Circuit, Blocks, Levels, LevelChecks] = [lookup("Circuit"), lookup("Blocks"), lookup("Levels"), lookup("LevelChecks")];

// Every block that comes with checks: { id, project, type, block, keys }, keys the levels to check.
function blocks_to_check() {
	const list = [];
	for (const type of Blocks.library_types()) {
		const project = Circuit.empty();
		project.blocks = Blocks.library_blocks(type);
		const block = Blocks.library(type);
		list.push({ id: block.id, project: project, type: type, block: block, keys: new Set(Circuit.levels) });
	}
	for (const example of Circuit.examples) {
		const document = example.build();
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
		for (const [block, keys] of levels) list.push({ id: example.id + ' ' + block.id, project: document, type: Blocks.type_of(block.id), block: block, keys: keys });
	}
	return list;
}

// The checks of one of them: { checks, lines, failed }, lines what to say about each.
function check({ project, type, block, keys }) {
	Blocks.bind(project.blocks);
	const made = { checks: {}, lines: [], failed: false };
	for (const { key, label, problem } of Levels.of(project, block)) {
		if (!keys.has(key) || (key === "behavior" && !Levels.is_drawn(project, block))) continue;
		if (problem) {
			made.lines.push(block.name + ", " + label + ": none. " + problem);
			continue;
		}
		const start = performance.now();
		const answer = Levels.finish(Levels.check(project, type, key));
		if (!answer.problem) made.checks[key] = answer.check;
		if (answer.problem || !answer.check.passed) made.failed = true;
		made.lines.push(block.name + ", " + label + ": " + (answer.problem || Levels.text(answer.check, { below: Levels.drawn_label(project, block) })) + " (" + Math.round(performance.now() - start) + " ms)");
	}
	return made;
}

function write(list, checks) {
	const lines = [];
	for (const [index, { id }] of list.entries())
		if (Object.keys(checks[index]).length) lines.push("\t\t" + JSON.stringify(id) + ": " + JSON.stringify(checks[index]));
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
}

function main() {
	const list = blocks_to_check();
	const only = process.argv.slice(2);
	const checks = [];
	const wanted = [];
	for (const [index, { id }] of list.entries()) {
		checks.push(LevelChecks.checks[id] || {});
		if (!only.length || only.includes(id)) wanted.push(index);
	}
	// Each worker gets the next block when it is done with one.
	let running = Math.min(os.availableParallelism(), wanted.length);
	for (let count = running; count > 0; count--) {
		const worker = new Worker(__filename);
		const next = () => worker.postMessage(wanted.length ? wanted.shift() : null);
		worker.on("message", ({ index, made }) => {
			checks[index] = made.checks;
			for (const line of made.lines) console.log(line);
			if (made.failed) process.exitCode = 1;
			next();
		});
		worker.on("error", (error) => {
			throw error;
		});
		worker.on("exit", () => {
			if (--running === 0) write(list, checks);
		});
		next();
	}
}

function work() {
	const list = blocks_to_check();
	parentPort.on("message", (index) => {
		if (index === null) parentPort.close();
		else parentPort.postMessage({ index: index, made: check(list[index]) });
	});
}

if (isMainThread) main();
else work();
