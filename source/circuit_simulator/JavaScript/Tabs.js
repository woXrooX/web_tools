/*
	circuit_simulator: which tabs the footer has, and what they open (the owner's layout, 2026-12-28; Roadmap.md, step 2.7). The footer itself is that of every tool with a canvas (Scripts/Panes/Footer.js): its row with ✕ and the edge that drags its height, how it is minimized, and its keys.

	Each tool of the circuit has a tab: the scope, the sweep, the debugger, the memory, the program, the microcode, the levels, the clock speed, the script and the problems, whose tab says how many there are, in the colour of the worst of them.
	What belongs to something that is selected (Explain it, Measure it and Test it in its panel) has a tab at the end from when it opens until its ✕ is pressed or another circuit opens.
	Below 840 px there are no panes beside the boards: what opens at the left and at the right opens in the footer, with a tab before the tools' for as long as it is open.
	Whatever a person does to open a tool opens the footer: a new probe, the status pill, a button in the panel (opened). A circuit that opens does not, where a person has minimized it (offer).

	Surfaces.js holds what is open, and has the tabs drawn again after each change (layout). The page that only shows a circuit (Viewing.js) has no footer, and does not start this.
*/
class Tabs {
	/////////////////////////// Static

	/////////// Variables

	// The tools of every circuit in their order, and what belongs to something that is selected: each one's surface, and the name on its tab, which for the second is that of what is open.
	static #tools = new Map([["scope", "Scope"], ["sweep", "Sweep"], ["debugger", "Debugger"], ["memory", "Memory"], ["program", "Program"], ["microcode", "Microcode"], ["levels", "Levels"], ["speed", "Clock speed"], ["script", "Script"], ["status", "Problems"]]);
	static #extras = new Map([["explain", "Explain"], ["gate", "Gate"], ["test", "Tests"]]);
	// Those of the second that have a tab, in the order in which they opened.
	static #kept = [];
	static #open = null;


	/////////// APIs

	// row: the footer's row; open(id): opens a tool.
	static start(row, open) {
		this.#open = open;
		Footer.start(row, {
			key: "web_tools.circuit_simulator",
			// The height that a browser has kept is that of the row and the tool together.
			kept_row: 44,
			front: () => Surfaces.front(),
			open: (id) => this.#show(id),
			close: () => Surfaces.put_away(),
			layout: () => Surfaces.layout(),
			away: (id) => this.#take_away(id),
			hint: (button, name, key) => {
				button.dataset.hint = name + " · " + key;
			}
		});
	}

	// A surface of the bottom place opens (Surfaces.open).
	static opened(id) {
		Footer.opened(id);
		if (this.#extras.has(id) && !this.#kept.includes(id)) this.#kept.push(id);
	}

	// The tool that a circuit brings by itself as it opens (App.js): a footer that a person has minimized stays so, and J brings that tool.
	static offer(id) {
		if (Footer.down) Footer.last = id;
		else Surfaces.open(id);
	}

	// Another circuit opens: what belonged to something in the one before has no tab any more.
	static forget() {
		this.#kept = [];
		if (this.#extras.has(Footer.last)) Footer.last = "scope";
		Footer.forget();
	}

	// sheet: what is open in the places that share the footer, oldest first, { id, label, place }; front: the id of the one that shows, or null.
	static layout(sheet, front) {
		const [beside, tools, extras] = [[], [], []];
		for (const { id, label, place } of sheet) {
			if (this.#extras.has(id)) this.#extras.set(id, label);
			if (place !== "bottom") beside.push(this.#tab(id, label, true));
		}
		for (const [id, label] of this.#tools) tools.push(this.#tab(id, label, false));
		for (const id of this.#kept) extras.push(this.#tab(id, this.#extras.get(id), true));
		Footer.layout([beside, tools, extras], front);
	}

	// An open surface has another name: its tab too, when it has one that names it, and keeps it once the surface is closed.
	static rename(id, name) {
		if (this.#tools.has(id)) return;
		if (this.#extras.has(id)) this.#extras.set(id, name);
		Footer.rename(id, name);
	}


	/////////// Helpers

	static #tab(id, label, away) {
		return { id: id, label: label, panel: Surfaces.body_id(id), away: away };
	}

	// Shows a tool, or what else is open behind its tab.
	static #show(id) {
		if (Surfaces.is_open(id)) Surfaces.show(id);
		else this.#open(id);
	}

	// A tab's ✕: what it shows closes, and the tab goes.
	static #take_away(id) {
		const at = this.#kept.indexOf(id);
		if (at >= 0) this.#kept.splice(at, 1);
		if (Footer.last === id) Footer.last = "scope";
		if (Surfaces.is_open(id)) Surfaces.dismiss(id);
		else Surfaces.layout();
	}
}
