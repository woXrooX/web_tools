/*
	circuit_simulator: the guided labs (roadmap step 9.5), from Ohm's law up to the computer, without the DOM: what a lab is, the circuit that it begins with, and how a step is checked. LessonsView.js shows them, LessonsWorker.js checks them beside the page, and Tests/lessons.js does every one of them.
	The interface calls them labs. The code calls them lessons, since a Lab is a circuit in a script's hands (Lab.js, Scripting.md), and that is what they are made with: a lesson draws its circuit and looks at the person's with what any script has.

	A lesson: { id, name, about, draw(lab), steps }, draw puts its circuit on an empty one.
	A step: { title, text, ask, hint, work, answer, solve(lab), check({ lab, given }), learned }.
	text: paragraphs, what there is to know and to do. ask: a question, { label, unit } for a number, { label, choices } for one of several, each [key, words]; left out where the step is only a change of the circuit. hint: a help on the way.
	work: how it is done, which "Show me" tells; answer: what to give then, as it is typed, or a choice's key; solve: the change, which "Show me" makes: the circuit is then the lab's own after this step (circuit). learned: what to take from it, once it passed.
	check: looks at a copy of the person's circuit, and at what they gave: a number in the unit's SI base, or a key. { passed, text }: whether it is done, and what was found, in words, with the engine's own numbers. Nothing is compared with a number that a text has:
	an answer is right if it is what this circuit does, and a change if the circuit then does what the step asks for, however it is made.

	What a circuit has of its lab is in its document: lab, { id, done }, done how many of its steps passed (Circuit.js), so it goes on after a reload and from a file.
*/
class Lessons {
	/////////////////////////// Static

	/////////// Variables

	// The labs in their groups, in the order in which each builds on those before it.
	static groups = [
		{ name: "Voltage, current and time", lessons: LessonsBasics.lessons },
		{ name: "Parts that switch and amplify", lessons: LessonsParts.lessons },
		{ name: "Logic, up to the computer", lessons: LessonsLogic.lessons }
	];


	/////////// APIs

	// Every lab, in order.
	static all() {
		const list = [];
		for (const { lessons } of this.groups) list.push(...lessons);
		return list;
	}

	// A lab by its id, and the one that follows it; or null.
	static find(id) {
		for (const lesson of this.all())
			if (lesson.id === id) return lesson;
		return null;
	}

	static after(id) {
		let found = false;
		for (const lesson of this.all()) {
			if (found) return lesson;
			found = lesson.id === id;
		}
		return null;
	}

	// The circuit of a lab once so many of its steps are done, as the lab itself does them: a new document. The caller leaves the types of parts as they were (Blocks.aside), as with an example.
	static circuit(id, done = 0) {
		const lesson = this.find(id);
		const lab = new Lab(lesson.name);
		lesson.draw(lab);
		for (const step of lesson.steps.slice(0, done))
			if (step.solve) step.solve(lab);
		lab.project.lab = { id: id, done: done };
		return lab.project;
	}

	// What was typed or chosen for a step's question, as its check takes it: { given, problem }, one of them null; both null for a step without a question.
	static read({ ask = null }, typed) {
		if (!ask) return { given: null, problem: null };
		if (ask.choices) {
			for (const [key] of ask.choices)
				if (key === typed) return { given: key, problem: null };
			return { given: null, problem: "Choose one of them first." };
		}
		const { value, problem } = Units.read(typed || '', ask.unit);
		return problem ? { given: null, problem: problem } : { given: value, problem: null };
	}

	/*
		Checks a step: { passed, text }. project: the person's circuit, which stays as it is; typed: as read takes it. An error of the circuit, as a part with an open end or a net's name that is gone, is a reason too.
	*/
	static check(id, index, project, typed = null) {
		const lesson = this.find(id);
		const step = lesson.steps[index];
		const { given, problem } = this.read(step, typed);
		if (problem) return { passed: false, text: problem };
		return Blocks.aside(() => {
			try {
				const { passed, text } = step.check({ lab: new Lab(lesson.name, structuredClone(project)), given: given });
				return { passed: passed, text: text };
			}
			catch (error) {
				return { passed: false, text: error.message };
			}
		});
	}

	// ---- what the checks are made of ----

	/*
		Whether a number that was given is the one that was found: { passed, text }. within: how far it may be from it, as a part of it. A wrong one gets a hint of how it is wrong, and not the right one.
	*/
	static judge({ given, found, within, unit, what }) {
		if (!Number.isFinite(found)) return { passed: false, text: what + " cannot be read in this circuit. Is everything still connected?" };
		if (Math.abs(given - found) <= within * Math.abs(found)) return { passed: true, text: "Right. " + what + " is " + this.#words(found, unit) + '.' };
		return { passed: false, text: this.#words(given, unit) + " is not it. " + this.#way(given, found, within) };
	}

	// Whether something is as a step asks for: found is wanted, to within a part of it.
	static reach({ found, wanted, within, unit, what }) {
		if (!Number.isFinite(found)) return { passed: false, text: what + " cannot be read in this circuit. Is everything connected?" };
		const passed = Math.abs(found - wanted) <= within * Math.abs(wanted);
		return { passed: passed, text: what + " is " + this.#words(found, unit) + (passed ? '.' : ". It should be " + this.#words(wanted, unit) + ", to within " + Units.format(within * 100, "percent") + '.') };
	}

	// The first of several answers that did not pass, or all of them in one.
	static first(answers) {
		const texts = [];
		for (const answer of answers) {
			if (!answer.passed) return answer;
			texts.push(answer.text);
		}
		return { passed: true, text: texts.join(' ') };
	}

	// Why a circuit is not the one that a step is about: a part that is gone, or that has another value than it should keep; or null. wanted: { R1: { resistance: 1000 } }.
	static kept(lab, wanted) {
		for (const [id, values] of Object.entries(wanted)) {
			const own = this.values(lab, id);
			for (const [key, value] of Object.entries(values)) {
				if (own[key] === value) continue;
				let [type, field] = [null, null];
				for (const part of lab.parts())
					if (part.id === id) type = part.type;
				for (const one of Parts.types[type].values)
					if (one.key === key) field = one;
				return { passed: false, text: id + " is to stay at " + Parts.shown(field, value) + ". It has " + Parts.shown(field, own[key]) + " now." };
			}
		}
		return null;
	}

	// The values of a part, or an error where it is gone.
	static values(lab, id) {
		for (const part of lab.parts())
			if (part.id === id) return part.values;
		throw new Error("The circuit has no " + id + " any more. Undo brings it back, and so does Put it back, which sets the circuit to how this step begins.");
	}

	// How many parts there are whose type begins like this.
	static count(lab, type) {
		let count = 0;
		for (const part of lab.parts())
			if (part.type.startsWith(type)) count++;
		return count;
	}

	// The parts with two ends that join two nets, each by its name, and "ground" for that: [{ id, type, values }].
	static between(lab, first, second) {
		lab.bind();
		const { project } = lab;
		const compiled = Circuit.compile(project);
		const node = (name) => {
			if (LabSheet.is_ground(name)) return 0;
			const { x, y } = LabNames.probe(project, name);
			return Circuit.probe_node(compiled, x, y);
		};
		const [one, other] = [node(first), node(second)];
		const list = [];
		for (const part of lab.parts()) {
			const nodes = compiled.part_nodes.get(part.id);
			if (nodes && nodes.length === 2 && (nodes[0] === one && nodes[1] === other || nodes[0] === other && nodes[1] === one)) list.push(part);
		}
		return list;
	}

	// The key of the number that is nearest to one, by their ratio, among { key: number }.
	static nearest(value, numbers) {
		let [best, least] = [null, Infinity];
		for (const [key, number] of Object.entries(numbers)) {
			const far = Math.abs(Math.log(value / number));
			if (far < least) [best, least] = [key, far];
		}
		return best;
	}

	// ---- what the circuits and the solutions are made of ----

	// Puts a probe of the scope on a point of the grid: beside a net's label, where its text has room.
	static probe(lab, [x, y]) {
		const { project } = lab;
		project.probes.push({ id: Circuit.next_probe_id(project), x: x, y: y });
		return lab;
	}

	// Takes a ground symbol or a label off a point of the grid.
	static take(lab, type, [x, y]) {
		const left = [];
		for (const part of lab.project.parts)
			if (part.type !== type || part.x !== x || part.y !== y) left.push(part);
		if (left.length !== lab.project.parts.length - 1) throw new Error("There is no " + type + " at " + x + ", " + y + '.');
		lab.project.parts = left;
	}

	// Takes a part away, by its name.
	static drop(lab, id) {
		const left = [];
		for (const part of lab.project.parts)
			if (part.id !== id) left.push(part);
		if (left.length !== lab.project.parts.length - 1) throw new Error("There is no " + id + '.');
		lab.project.parts = left;
	}

	// Takes the wire that goes from one point to another away.
	static cut(lab, from, to) {
		const left = [];
		for (const wire of lab.project.wires) {
			const [first, last] = [wire.points[0], wire.points[wire.points.length - 1]];
			if (String(first) !== String(from) || String(last) !== String(to)) left.push(wire);
		}
		if (left.length !== lab.project.wires.length - 1) throw new Error("There is no wire from " + from + " to " + to + '.');
		lab.project.wires = left;
	}


	/////////// Helpers

	static #words(value, unit) {
		return LabSheet.words(value, unit);
	}

	// How a wrong number is wrong, as far as it helps: another prefix, another sign, too much or too little.
	static #way(given, found, within) {
		const ratio = given / found;
		if (ratio < 0) return Math.abs(-ratio - 1) <= within ? "The number is right and its sign is not." : "Its sign is the other one.";
		if (!ratio) return "It is not nothing.";
		const thousands = Math.round(Math.log10(ratio) / 3);
		if (thousands && Math.abs(ratio / 1000 ** thousands - 1) <= within) return "The digits are right and the prefix is not: m is a thousandth, µ a millionth, k a thousand, M a million.";
		return ratio > 1 ? "It is less than that." : "It is more than that.";
	}
}
