/*
	circuit_simulator: a script's text and what comes of it (roadmap step 9.2), without the DOM: the same in the page's worker (ScriptWorker.js) and in Node (node.js, Tests/scripts.js), so that a script that runs in the one runs in the other.

	The text is the body of a function in strict mode (wrapped), so what it declares is its own, and a return ends it. It has three names besides JavaScript's: Lab, the class; check, a LabChecks of its own; and show(...), which hands out what it is given: a circuit to open, or
	curves to draw. Nothing here keeps a script from what else is there: the page runs it where nothing of it is (ScriptHost.js).
*/
class LabScript {
	/////////////////////////// Static

	/////////// Variables

	// What an error's trace calls the script where it is run here.
	static file = "script.js";

	// How much of a value console.log writes in the page: so many entries of a list, lists in lists so deep, and so many letters in all.
	static #most = { entries: 100, depth: 3, letters: 10000 };


	/////////// APIs

	/*
		Runs a script to its end. told: { check(result), show(item) }, each called as it happens (LabChecks; shown). work(code): runs JavaScript in the global scope, where an error's trace calls it file: how Node does that, or null for an eval, which does not tell the line of a text
		that is no JavaScript. Returns { problem, line, checks }: problem, why it stopped, or null; line, where in the script, from 1, or null where the engine does not say; and checks, its LabChecks.
	*/
	static run(text, told = {}, work = null) {
		const { checks, end } = this.begin(told);
		const result = { problem: null, line: null, checks: checks };
		try {
			// An eval that is not called by its name runs in the global scope.
			if (work) work(this.wrapped(text));
			else (0, eval)(this.wrapped(text) + "\n//# sourceURL=" + this.file);
		}
		catch (error) {
			Object.assign(result, this.problem(error, this.lines(text)));
		}
		finally {
			end();
		}
		return result;
	}

	// The text as it runs. Its lines keep their numbers.
	static wrapped(text) {
		return `(function () { "use strict"; ` + text + "\n})();";
	}

	/*
		What a worker's text ends with, after the tool's classes (ScriptHost.js): a line that starts ScriptWorker.js with the open circuit's file, then the script, from the next line on, and what ScriptWorker.js does where it stops and at its end. before: how many lines stand over
		the script's first one there, which is what before gives for the classes' lines.
		In the file's text the two letters that end a line in JavaScript but not in JSON are written as escapes, so that they move no line.
	*/
	static ending(text, opened, before) {
		const file = JSON.stringify(opened).replace(/[\u2028\u2029]/g, (letter) => "\\u" + letter.charCodeAt(0).toString(16));
		return "\nScriptWorker.start(" + file + ", " + before + ", " + this.lines(text) + ");\ntry { " + this.wrapped(text) + " }\ncatch (error) { ScriptWorker.stop(error); }\nScriptWorker.end();\n";
	}

	static before(lines) {
		return lines + 1;
	}

	// How many lines a text has.
	static lines(text) {
		let count = 1;
		for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) count++;
		return count;
	}

	// Puts check and show where a script finds them. Returns { checks, end }: its LabChecks, and what takes the two away again.
	static begin({ check = null, show = null }) {
		const checks = new LabChecks(check);
		const before = { check: globalThis.check, show: globalThis.show };
		globalThis.check = checks;
		globalThis.show = (...things) => {
			for (const item of this.shown(things)) if (show) show(item);
		};
		const end = () => {
			for (const [name, value] of Object.entries(before))
				if (value === undefined) delete globalThis[name];
				else globalThis[name] = value;
		};
		return { checks: checks, end: end };
	}

	/*
		What stopped a script of so many lines, and where: { problem, line }. The line is the first one of the script in the error's trace. file: what the trace calls the text that the script is in, and before: how many lines stand over it there.
	*/
	static problem(error, lines, file = this.file, before = 0) {
		if (!error || typeof error !== "object" || typeof error.message !== "string") return { problem: String(error), line: null };
		const problem = (error.name && error.name !== "Error" ? error.name + ": " : '') + error.message;
		for (const [, number] of String(error.stack || '').matchAll(new RegExp(file.replace(/[^\w/]/g, "\\$&") + ":(\\d+)", 'g'))) {
			const line = Number(number) - before;
			if (line >= 1) return error.name === "SyntaxError" ? this.syntax(problem, line, lines) : { problem: problem, line: Math.min(line, lines) };
		}
		return { problem: problem, line: null };
	}

	// The same for a text that is no JavaScript. What goes wrong only after its last line is something that is still open there.
	static syntax(problem, line, lines) {
		return line > lines ? { problem: "SyntaxError: The script ends while something in it is still open: a {, a (, a [ or a text in backticks.", line: lines } : { problem: problem, line: line };
	}

	/*
		What show was given, as plain data: a circuit is { type: "circuit", name, parts, text }, parts how many it has and text its file; the result of an analysis, and curves and signals that run across the same, all in one, are { type: "plot", title, data }, data
		as Plot.js takes it but for its colours.
	*/
	static shown(things) {
		const items = [];
		const curves = [];
		for (const thing of things.flat())
			if (thing instanceof Lab) items.push({ type: "circuit", name: thing.name, parts: thing.parts().length, text: thing.save() });
			else if (thing instanceof LabResult) items.push({ type: "plot", title: thing.signals.join(", "), data: thing.plot() });
			else if (thing instanceof LabCurve || thing instanceof LabSignal) curves.push(thing);
			else throw new Error("show takes a circuit, the result of an analysis, and curves, not " + (thing === null || typeof thing !== "object" ? String(thing) : "that") + ". console.log writes text and numbers.");
		if (curves.length) items.push(this.#drawn(curves));
		if (!items.length) throw new Error("show needs something: a circuit, the result of an analysis, or curves.");
		return items;
	}

	// An item as a line of text, for where nothing can be drawn.
	static line_of({ type, name, parts, data }) {
		if (type === "circuit") return "Circuit “" + name + "”: " + parts + (parts === 1 ? " part." : " parts.");
		const { x, traces, curves } = data;
		const lines = [];
		for (const [place, { label, unit }] of traces.entries()) {
			let [low, high, count] = [Infinity, -Infinity, 0];
			for (const { ys } of curves)
				for (const value of ys[place]) {
					if (!Number.isFinite(value)) continue;
					[low, high] = [Math.min(low, value), Math.max(high, value)];
					count++;
				}
			lines.push("Plot of " + label + ": " + (count ? count + (count === 1 ? " point" : " points") + (curves.length > 1 ? " in " + curves.length + " curves" : '') + " across " + x.label + ", from " + LabSheet.words(low, unit) + " to " + LabSheet.words(high, unit) : "no points") + '.');
		}
		return lines.join('\n');
	}

	/*
		What console.log writes in the page, as one text: a text as it is, a number as JavaScript has it, a list or an object with what is in it, as far as anyone would read it, and what a script made by its name.
		Node has its own way to write these.
	*/
	static written(values) {
		const words = [];
		for (const value of values) words.push(typeof value === "string" ? value : this.#print(value, []));
		const text = words.join(' ');
		return text.length > this.#most.letters ? text.slice(0, this.#most.letters) + '…' : text;
	}


	/////////// Helpers

	// A value inside another, those around it in a list.
	static #print(value, around) {
		if (typeof value === "string") return JSON.stringify(value);
		if (typeof value === "bigint") return value + 'n';
		if (typeof value === "function") return value.name ? "function " + value.name : "a function";
		if (value === null || typeof value !== "object") return String(value);
		if (value instanceof Error) return value.name + ": " + value.message;
		if (value instanceof Date) return String(value);
		const brief = this.#brief(value);
		if (brief !== null) return brief;
		if (around.includes(value)) return "itself";
		const inside = around.concat([value]);
		const listed = Array.isArray(value) || value instanceof Set || (ArrayBuffer.isView(value) && !(value instanceof DataView));
		const [first, last] = listed ? ['[', ']'] : ["{ ", " }"];
		if (inside.length > this.#most.depth) return first + '…' + last;
		const words = [];
		let left_out = 0;
		for (const item of listed ? value : value instanceof Map ? value.entries() : Object.entries(value))
			if (words.length === this.#most.entries) left_out++;
			else if (listed) words.push(this.#print(item, inside));
			else words.push((typeof item[0] === "string" && /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(item[0]) ? item[0] : this.#print(item[0], inside)) + ": " + this.#print(item[1], inside));
		if (left_out) words.push("and " + left_out + " more");
		return words.length ? first + words.join(", ") + last : listed ? "[]" : "{}";
	}

	// What the interface's own objects are, in a few words, or null for another object.
	static #brief(value) {
		const counted = (count, one) => count + ' ' + one + (count === 1 ? '' : 's');
		if (value instanceof Lab) return "circuit “" + value.name + "”, " + counted(value.parts().length, "part");
		if (value instanceof LabSheet) return "block's sheet, " + counted(value.parts().length, "part");
		if (value instanceof LabRun) return "run, at " + Units.format(value.time, "second");
		if (value instanceof LabCurve) return "curve of " + value.label + ", " + counted(value.x.length, "point");
		if (value instanceof LabSignal) return "signal " + value.label + ", " + counted(value.times.length, "value");
		if (value instanceof LabResult) return "result for " + value.signals.join(", ");
		if (value instanceof LabChecks) return LabChecks.summary(value.count, value.results.length);
		return null;
	}

	/*
		Curves and signals in one plot. Each keeps its own points, so where they are not the same ones each trace is a curve of its own there, with nothing for the others.
	*/
	static #drawn(curves) {
		const traces = [];
		const lines = [];
		const x_unit = curves[0] instanceof LabSignal ? "second" : curves[0].x_unit;
		for (const [place, curve] of curves.entries()) {
			const steps = curve instanceof LabSignal;
			if ((steps ? "second" : curve.x_unit) !== x_unit) throw new Error("show draws curves in one plot where the same runs across: " + curves[0].label + " and " + curve.label + " do not.");
			const { x, y } = steps ? this.#steps(curve) : curve;
			const unit = steps ? "none" : curve.unit;
			traces.push({ id: String(place), label: curve.label, unit: unit, scale: unit });
			const ys = [];
			for (let trace = 0; trace < curves.length; trace++) ys.push(trace === place ? y.slice() : new Array(x.length).fill(NaN));
			lines.push({ label: null, name: null, faint: false, x: x.slice(), ys: ys });
		}
		const labels = [];
		for (const { label } of curves) labels.push(label);
		return { type: "plot", title: labels.join(", "), data: { x: { label: curves[0].x_label || "Time", unit: x_unit, log: false, gap: null, probe: null }, traces: traces, curves: lines, title: null, lower: null, marks: [], read: null, note: '' } };
	}

	// What a signal of logic had, as a number, with an upright line at each change: { x, y }.
	static #steps(signal) {
		const { times, values } = signal;
		const [x, y] = [[], []];
		for (const [index, time] of times.entries()) {
			if (index) {
				x.push(time);
				y.push(LabSignal.number(values[index - 1]));
			}
			x.push(time);
			y.push(LabSignal.number(values[index]));
		}
		return { x: x, y: y };
	}
}
