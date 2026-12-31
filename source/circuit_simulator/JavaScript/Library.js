/*
	circuit_simulator: the part library. It finds part types by name, search word, part number and value, reads the
	values a search sets, finds parts on the board by name, gives a type's details before it is placed, lists the types
	that can replace a placed part, and keeps the types placed last. No DOM: Node tests it (Tests/library.js), and
	App.js draws it, in the hardware picker (roadmap step 2.8).

	Every part type (Parts.types) has a name (its label), a category (Parts.categories), search words, a one-line
	summary and its model's source (Parts.source).

	A query is words and values in any order: "r 4.7k", "c 100 nF", "led red", "sine 5V 1kHz", "R12".
	- A word matches a part type's terms: the words of its name, its id prefix (R, C, GND), its category, its search
	  words, and for a vendor part its model's part number, name and kind. Case, accents and punctuation do not matter.
	  A chip of the 74 series is also called by its number without the letter of its revision, and by that without its family: a 74LS161A is a 74LS161 and a 74161.
	  A word matches a term it equals or begins; a word of three or more characters also matches inside a term, so
	  "4148" finds the 1N4148.
	- A value is a number with an optional SI prefix and unit, or the RKM code of IEC 60062 (roadmap step 2.5), read by
	  Units.read as the value fields read it: 4.7k, 4k7, 100n, 4n7, 2R2, 100 nF, 5 V, 1 kHz. A trailing R is the code's
	  (47R is 47 Ω), not the SI prefix ronna. A number and its prefix or unit may be typed apart ("4.7 kΩ"). Values set the type's
	  quick fields (Parts.types[type].quick, or every value field in order): a value with a unit sets the first field
	  of that unit not yet set, then each value without a unit sets the next field not yet set. So "r 4.7k" is a
	  4.7 kΩ resistor, "r 4.7k 0.5W" one rated 0.5 W, and "sine 5V 1kHz" a sine of 5 V at 1 kHz. A wiper's place is in
	  percent (roadmap step 2.6): "pot 4k7 30" and "pot 30 % 4.7k" are both a 4.7 kΩ potentiometer at 30 %.
	- Every word must be one of the type's terms or one of its values, or the type is not listed.
	- A value out of its field's range, or values the type refuses together (Parts.types[type].valid), give a result
	  that says why (Parts.problem, with the value's caution: "c 4M7" says M is mega) and cannot be placed. When no word
	  matched the type, only values, such a result is left out: "4.7k" lists the resistor, not a capacitor of 4.7 kF.
	- A word that starts like a number but is neither a value nor a term ("4,7k", "1meg", "3V3") adds a note saying
	  why, as a value field would (Units.read). Nothing is guessed.
	- Net labels and power symbols (roadmap step 2.4) take a name instead of values: when a word of the query is one of
	  their terms exactly (a whole word, not its beginning: "label", "net", "power", "pwr") and other words are not, those
	  other words, as typed, are the name: "label clk" is a net label named clk, "power vdd" a power symbol named VDD
	  (a power symbol's name in capitals, as supply nets are written). A query of one word that is a supply's name
	  (vcc, vdd, vee, vss, vbat, vbus, vin, vref, v+, v-, or a signed voltage or one with v for its point: +5v, -12v,
	  3v3) lists a power symbol of that name. Otherwise the name is the type's default (Parts.default_name: the next free
	  NET1, NET2 among the board's names, or VCC). A name a net cannot take is refused with the reason. When such a
	  result is listed, no word gets a note: its words are the name.
	- Breadboards (roadmap step 5.1) are found by the words of their names and "breadboard": "breadboard", "bb830", "breadboard half". A number
	  alone is a value, never a board: "400" finds 400 Ω, "breadboard 400" the BB400.
	Results are ranked by how well their words matched (#scores); values add nothing. Of equal ones, one whose whole name was
	typed comes first ("register" before "register bit"), and the others keep the library's order (Parts.order, then its blocks, also those that the circuit has already), the circuit's own blocks after it and breadboards last. A query that is the name of a part on the board (R12, in any case) lists that part first; one that
	begins names and has a digit (R1) lists those parts after the library's results.
*/
class Library {
	/////////////////////////// Static

	/////////// Variables

	// How many part types recent() keeps.
	static recent_limit = 6;

	// How well a word matches a part type, best first: its id prefix, a word of its name, one of its other terms, the beginning of a word of its name, of another term, the inside of a term.
	static #scores = { prefix: 6, name: 5, word: 4, name_start: 3, word_start: 2, inside: 1 };

	// How many parts on the board a beginning of names lists.
	static #board_limit = 8;

	// A number alone, with no prefix or unit.
	static #number = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

	// A word that is a supply's name on its own (see the header).
	static #rail = /^(?:v(?:cc|dd|ee|ss|bat|bus|in|ref)|v[+-]|[+-]\d+(?:\.\d+)?v\d*|\d+v\d+)$/i;

	// Part ids in order, with numbers compared as numbers (R2 before R10).
	static #names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

	// The terms of each part type, by its definition, made on first use: a block's is another one after an edit of it. And the units of every value field but "none".
	static #terms = new WeakMap();
	static #units = null;


	/////////// APIs

	// Every type there is to place, in order: the part types, then the library's blocks and the open circuit's (Blocks.listed). kinds: Blocks.kinds of these, where they are known already.
	static types(kinds) {
		return Parts.order.concat(Blocks.listed(kinds));
	}

	/*
		Where several of these have one name, as after one of two blocks that were the same was changed, which instances each of the circuit's own is: Map(its type -> their paths), none for a block that the circuit has without an instance of it.
	*/
	static places(project) {
		const places = new Map();
		const named = new Map();
		const kinds = Blocks.kinds(project);
		for (const type of this.types(kinds)) {
			const { label } = Parts.types[type];
			for (const one of named.has(label) ? [named.get(label), type] : [])
				if (Blocks.id_of(one) !== null) places.set(one, []);
			named.set(label, type);
		}
		if (!places.size) return places;
		for (const { id, block } of Blocks.inside(project, () => false)) {
			const type = block ? Blocks.type_of(kinds.get(block.id)) : null;
			if (places.has(type)) places.get(type).push(id);
		}
		return places;
	}

	// The categories that have parts, in order, each with its part types in the library's order.
	static categories() {
		const list = [];
		const all = this.types();
		for (const category of Parts.categories) {
			const types = [];
			for (const type of all)
				if (Parts.types[type].category === category.key) types.push(type);
			if (types.length) list.push({ key: category.key, label: category.label, types: types });
		}
		return list;
	}

	/*
		The results for a query, best first, and notes on what in it could not be read: { results, notes }. parts: the
		parts on the board. A result is { kind: "part", type, values, problem, score }, where values are the fields the
		query set and problem says why it cannot be placed, or null, and for a named type name, the name it gets; or
		{ kind: "board", id, type }, or for a breadboard { kind: "breadboard", type }. An empty query lists every part type, the recent ones first (recent: types, newest
		first).
	*/
	static search(query, parts = [], recent = []) {
		const text = String(query).trim();
		const all = this.types();
		if (!text) {
			const types = this.recent(recent).concat(all);
			return { results: types.filter((type, index) => types.indexOf(type) === index).map((type) => this.#named({ kind: "part", type: type, values: {}, problem: null, score: 0 }, null, parts)), notes: [] };
		}
		const tokens = this.#tokens(text);
		const library = [];
		for (const type of tokens.length ? all : []) {
			const result = Parts.types[type].named ? this.#match_named(type, tokens, parts) : this.#match_type(type, tokens);
			if (result) library.push(result);
		}
		const is_whole = (type) => Parts.types[type].label.toLowerCase() === text.toLowerCase();
		// A block of the library that the circuit has already is one of the circuit's types, but keeps its place in the library's order: the same query finds the same one again.
		const order = Parts.order.slice();
		for (const type of Blocks.library_types()) order.push(Blocks.placeable(type));
		order.push(...all);
		library.sort((a, b) => b.score - a.score || is_whole(b.type) - is_whole(a.type) || order.indexOf(a.type) - order.indexOf(b.type));
		// The sort is stable, so of equal ones the parts come first.
		const found = library.concat(this.#match_boards(tokens)).sort((a, b) => b.score - a.score);
		const name = text.toLowerCase();
		const exact = parts.filter((part) => part.id.toLowerCase() === name);
		const begun = /\d/.test(name) ? parts.filter((part) => part.id.toLowerCase() !== name && part.id.toLowerCase().startsWith(name)) : [];
		begun.sort((a, b) => this.#names.compare(a.id, b.id));
		const board = (list) => list.map((part) => ({ kind: "board", id: part.id, type: part.type }));
		const notes = library.some((result) => Parts.types[result.type].named) ? [] : this.#notes(tokens);
		return { results: board(exact).concat(found, board(begun.slice(0, this.#board_limit))), notes: notes };
	}

	// The value fields of a type that a search sets (quick add's before step 2.8), in order: Parts.types[type].quick, or every value field.
	static quick_fields(type) {
		const definition = Parts.types[type];
		return definition.quick || definition.values.map((field) => field.key);
	}

	// A type's values: its defaults, with the given ones over them.
	static values(type, values = {}) {
		const all = {};
		for (const field of Parts.types[type].values) all[field.key] = field.initial;
		return Object.assign(all, values);
	}

	/*
		A type's details, shown before it is placed (roadmap step 2.8, the "Honest" rule's one tap): what it is, its
		values with their valid ranges, its ratings, its model and the level that simulates it, and their sources.
		values: the fields a search set, over the defaults; name: a named type's name. Returns { type, label, prefix,
		category (its label), summary, name, values, ratings, model, level, sources }:
		- values: its value fields but the ratings, each { key, label, value, unit, suffix, min, max, hint, choices }, value
		  the one the part gets and min to max its valid range, or for a field with choices (roadmap step 3.2) choices
		  the values it can take (Parts.range_text); for one that is a text also text, loose, most, brief and what holds while it is empty (Parts.js);
		- ratings: its rating fields, in the same shape (the ratings a person sets from the part they picked), or for a
		  vendor part the absolute maximum ratings of its datasheet (Models.js), each { key, label, value, unit, condition };
		- model: its lines (Parts.model_lines); level: Parts.level, or null for a marker;
		- sources: [{ label, text }], its model's, a vendor part's ratings', heat's (Parts.heat_source), licence (roadmap step 4.1) and light's, an instrument's datasheet's
		  and its maker's other sources (Parts.instrument_sources), and for a block with a behavior its logic family's (roadmap step 6.9).
		Every number in it is one of the definition's (Parts.js, a vendor part's model card in Models.js, SPICE's nominal
		temperature in Physics.js), or of values: none is typed twice (Tests/library.js).
	*/
	static details(type, values = {}, name = null) {
		const definition = Parts.types[type];
		const all = this.values(type, values);
		const row = (field) => ({ key: field.key, label: field.label, value: all[field.key], unit: field.unit, suffix: field.suffix || null, min: field.min, max: field.max, hint: field.hint || null, choices: field.choices || null, text: Boolean(field.text), loose: Boolean(field.loose), most: field.most || null, brief: field.brief || null, empty: field.empty ? field.empty(all) : '' });
		const details = {
			type: type,
			label: definition.label,
			prefix: definition.prefix,
			category: Parts.categories.find((category) => category.key === definition.category).label,
			summary: definition.summary,
			name: definition.named ? (name === null ? Parts.default_name(type, []) : name) : null,
			values: definition.values.filter((field) => !field.rating).map(row),
			ratings: definition.values.filter((field) => field.rating).map(row),
			model: Parts.model_lines(type),
			level: Parts.level(type),
			sources: []
		};
		if (!definition.model) {
			details.sources.push({ label: "Model", text: definition.source });
			if (definition.instrument) details.sources.push(...Parts.instrument_sources(type));
			if (definition.behaving) details.sources.push({ label: "Its pins, running from its behavior", text: BehaviorBlocks.source(definition.behaving) });
			return details;
		}
		const entry = Models.card(definition.model);
		const ratings = entry.ratings;
		details.ratings = Parts.ratings.filter((rating) => typeof ratings[rating.key] === "number").map((rating) => ({ key: rating.key, label: rating.label, value: ratings[rating.key], unit: rating.unit, condition: rating.condition ? ratings[rating.condition] : null }));
		details.sources.push({ label: "Model", text: entry.source }, { label: "Ratings", text: ratings.source });
		if (entry.thermal) details.sources.push({ label: "Heat", text: Parts.heat_source(entry) });
		if (entry.licence) details.sources.push({ label: "Licence", text: entry.licence });
		if (entry.light) details.sources.push({ label: "Light", text: entry.light.source });
		return details;
	}

	// A part of a type with these values (and name, for a named type), off the board: what a result would place, for showing its caption.
	static sample(type, values = {}, name = null) {
		const part = Parts.create(type, 0, 0, []);
		Object.assign(part.values, values);
		if (name !== null && Parts.types[type].named) part.name = name;
		return part;
	}

	// The part types that can replace a part and keep its wires: those with the same pins at the same places (#with_pins), and of the same level, a marker for a marker. An instance of a block runs at several, so any other block will do.
	static replacements(part) {
		const { type } = part;
		const pins = JSON.stringify(Parts.offsets(part));
		const level = (one) => Parts.types[one].block ? Parts.levels[0] : Parts.level(one);
		// A block that is exactly the same is no other one.
		const id = Blocks.id_of(type);
		const kinds = Blocks.kinds(Blocks.bound());
		const own = id === null ? type : Blocks.type_of(kinds.get(id));
		const found = [];
		for (const other of this.types(kinds))
			if (other !== own && level(other) === level(type) && JSON.stringify(Parts.offsets(this.#with_pins(this.sample(other), part))) === pins) found.push(other);
		return found;
	}

	/*
		A part of another type in a placed part's place: the same grid point, rotation and flip, so its pins land where the
		old one's were and its wires stay connected. It keeps the old id when the prefixes match (V1 stays V1), otherwise
		takes the next free id of its own prefix. Its values are the new type's defaults, but those that decide the pins (#with_pins); a named type keeps the old
		part's name, when it had one, so the net keeps its name. On a breadboard (roadmap step 5.1) it takes the old one's holes when its
		leads sit the same way in the same order (Packages.same_leads); else it waits in the tray, as its pins would join other strips. null when the pins differ.
	*/
	static replacement(part, type, parts) {
		if (!this.replacements(part).includes(type)) return null;
		const created = this.#with_pins(Parts.create(type, part.x, part.y, parts.filter((item) => item !== part)), part);
		if (Parts.types[type].prefix === Parts.types[part.type].prefix) created.id = part.id;
		if (Parts.types[type].named && Parts.net_name(part) !== null) created.name = part.name;
		Parts.orient(created, { rotation: part.rotation, flip: Boolean(part.flip) });
		if (part.place && Packages.same_leads(part, created)) created.place = JSON.parse(JSON.stringify(part.place));
		return created;
	}

	// Recent part types, newest first: type first when given, then the list's known types, without repeats, at most recent_limit.
	static recent(list, type = null) {
		const known = Array.isArray(list) ? list.filter((item) => typeof item === "string" && Object.hasOwn(Parts.types, item)) : [];
		const all = (type ? [type] : []).concat(known);
		return all.filter((item, index) => all.indexOf(item) === index).slice(0, this.recent_limit);
	}


	/////////// Helpers

	// A part with the values of another that decide its pins, as a gate's number of inputs (Wiring.other_pins). All others stay its own.
	static #with_pins(part, other) {
		for (const { key } of Parts.types[part.type].values) {
			if (!Object.hasOwn(other.values, key)) continue;
			const chosen = { [key]: other.values[key] };
			if (Wiring.other_pins(part, chosen)) Object.assign(part.values, chosen);
		}
		return part;
	}

	/*
		The query's words, each { text, normal, value }. Spaces, semicolons and commas part words, but not a comma
		between digits, which is a decimal comma or a thousands separator: "4,7k" stays one word, which no value reads
		(it gets a note), rather than two values. A number and the prefix or unit typed apart after it are one word.
	*/
	static #tokens(text) {
		const words = text.split(/[\s;]+|,(?!\d)|(?<!\d),/).filter(Boolean);
		const tokens = [];
		for (let index = 0; index < words.length; index++) {
			let word = words[index];
			const next = words[index + 1];
			if (next !== undefined && this.#number.test(word) && /^[^\d.+-]/.test(next) && this.#value(word + next)) {
				word += next;
				index++;
			}
			tokens.push({ text: word, normal: this.#normal(word), value: this.#value(word) });
		}
		return tokens.filter((token) => token.normal || token.value);
	}

	/*
		A typed value, { number, unit, caution }, with unit null when none was typed, or null when the text is no value
		(Units.read). A number with a trailing R (47R) is read in ohms first, as the RKM code writes it.
	*/
	static #value(text) {
		const units = /^[+-]?\d+R$/.test(text) ? ["ohm", "none"] : ["none"];
		for (const unit of units.concat(this.#field_units())) {
			const read = Units.read(text, unit);
			if (!read.problem) return { number: read.value, unit: unit === "none" ? null : unit, caution: read.caution };
		}
		return null;
	}

	// The units of every type's value fields, but "none".
	static #field_units() {
		if (!this.#units) {
			const units = new Set();
			for (const type of Parts.order)
				for (const field of Parts.types[type].values) units.add(field.unit);
			units.delete("none");
			this.#units = Array.from(units);
		}
		return this.#units;
	}

	// A word or term as it is compared: lowercase, without accents or punctuation ("Würth" is wurth, "WL-TMRW" wltmrw).
	static #normal(text) {
		return String(text).normalize("NFD").replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
	}

	// A part type's terms: { prefix, name, words } (see the header).
	static #terms_of(type) {
		const definition = Parts.types[type];
		if (this.#terms.has(definition)) return this.#terms.get(definition);
		const other = [definition.words || '', definition.category || ''];
		if (definition.model) {
			const entry = Models.card(definition.model);
			other.push(definition.model, entry.name, entry.kind);
		}
		const terms = { prefix: this.#normal(definition.prefix), name: this.#names_of(definition.label), words: this.#split(other.join(' ')) };
		this.#terms.set(definition, terms);
		return terms;
	}

	// The terms of a type's name: its words, and a 74-series chip's shorter numbers (see the header).
	static #names_of(label) {
		const terms = this.#split(label);
		for (const term of terms.slice()) {
			const chip = /^74([a-z]+)(\d+)[a-z]?$/.exec(term);
			if (chip) terms.push("74" + chip[1] + chip[2], "74" + chip[2]);
		}
		return terms;
	}

	// The terms of a text: each word whole, and its pieces between punctuation ("Small-signal" gives smallsignal, small and signal).
	static #split(text) {
		const terms = [];
		for (const word of String(text).split(/\s+/)) {
			for (const piece of [word].concat(word.split(/[^\p{L}\p{N}]+/u))) {
				const term = this.#normal(piece);
				if (term && !terms.includes(term)) terms.push(term);
			}
		}
		return terms;
	}

	// How well a word matches a type's terms: one of #scores, or 0.
	static #match_word(word, terms) {
		const scores = this.#scores;
		if (word === terms.prefix) return scores.prefix;
		if (terms.name.includes(word)) return scores.name;
		if (terms.words.includes(word)) return scores.word;
		if (terms.name.some((term) => term.startsWith(word))) return scores.name_start;
		if (terms.words.some((term) => term.startsWith(word))) return scores.word_start;
		if (word.length >= 3 && terms.name.concat(terms.words).some((term) => term.includes(word))) return scores.inside;
		return 0;
	}

	// The result for a type, or null when a word of the query is neither one of its terms nor one of its values.
	static #match_type(type, tokens) {
		const terms = this.#terms_of(type);
		let score = 0;
		const typed = [];
		for (const token of tokens) {
			const match = token.normal ? this.#match_word(token.normal, terms) : 0;
			if (match) score += match;
			else if (token.value) typed.push(token.value);
			else return null;
		}
		const assigned = this.#assign(type, typed);
		if (!assigned) return null;
		const values = assigned.values;
		const problem = this.#problem(type, values, assigned.cautions);
		if (problem && score === 0) return null;
		return { kind: "part", type: type, values: values, problem: problem, score: score };
	}

	// The breadboards of which every word of a query is a term (see the header): [{ kind: "breadboard", type, score }].
	static #match_boards(tokens) {
		const found = [];
		for (const type of Breadboard.order) {
			const entry = Breadboard.types[type];
			const terms = { prefix: "bb", name: this.#split(entry.label), words: this.#split(entry.names + " solderless breadboards") };
			let score = 0;
			let every = true;
			for (const token of tokens) {
				const match = token.normal ? this.#match_word(token.normal, terms) : 0;
				if (!match) every = false;
				else if (!/^\d+$/.test(token.normal)) score += match;
			}
			if (every && score) found.push({ kind: "breadboard", type: type, score: score });
		}
		return found;
	}

	/*
		The result for a named type (see the header), or null: every word is one of its terms (the default name); or some
		words are its terms exactly and the others, as typed, are the name; or the query is one word that is a supply's
		name, for a type whose names are written in capitals.
	*/
	static #match_named(type, tokens, parts) {
		const terms = this.#terms_of(type);
		const matches = tokens.map((token) => token.normal ? this.#match_word(token.normal, terms) : 0);
		const result = { kind: "part", type: type, values: {}, problem: null, score: 0 };
		if (matches.every((match) => match > 0)) {
			result.score = matches.reduce((sum, match) => sum + match, 0);
			return this.#named(result, [], parts);
		}
		const exact = matches.map((match) => match >= this.#scores.word);
		if (exact.some(Boolean)) {
			result.score = matches.reduce((sum, match, index) => sum + (exact[index] ? match : 0), 0);
			return this.#named(result, tokens.filter((token, index) => !exact[index]).map((token) => token.text), parts);
		}
		if (Parts.types[type].named.capitals && tokens.length === 1 && this.#rail.test(tokens[0].text)) return this.#named(result, [tokens[0].text], parts);
		return null;
	}

	/*
		A result with its named type's name: the words given, joined by spaces (in capitals for a type whose names are
		written so), or with none the type's default name among the board's parts; refused when a net cannot take it.
		Other types' results are left as they are.
	*/
	static #named(result, words, parts) {
		const named = Parts.types[result.type].named;
		if (!named) return result;
		const typed = words && words.length ? Parts.clean_name(words.join(' ')) : '';
		result.name = !typed ? Parts.default_name(result.type, parts) : named.capitals ? typed.toUpperCase() : typed;
		result.problem = Parts.name_problem(result.name);
		return result;
	}

	// The type's quick fields set from typed values (see the header), with their cautions by field: { values, cautions }, or null when a value finds no field.
	static #assign(type, typed) {
		const definition = Parts.types[type];
		const fields = this.quick_fields(type).map((key) => definition.values.find((field) => field.key === key));
		const values = {};
		const cautions = {};
		const take = (value, fits) => {
			const field = fields.find((item) => !Object.hasOwn(values, item.key) && fits(item));
			if (!field) return false;
			values[field.key] = value.number;
			if (value.caution) cautions[field.key] = value.caution;
			return true;
		};
		for (const value of typed) {
			if (value.unit !== null && !take(value, (field) => field.unit === value.unit)) return null;
		}
		for (const value of typed) {
			if (value.unit === null && !take(value, () => true)) return null;
		}
		return { values: values, cautions: cautions };
	}

	/*
		Why a part of this type cannot take these values (Parts.problem, the others at their defaults), or null. A value
		out of its field's range that was probably not meant gets its caution (Units.read): "c 4M7" is 4.7 MF, and M is
		mega. cautions: the typed values' cautions, by field.
	*/
	static #problem(type, values, cautions) {
		const problem = Parts.problem(type, this.values(type, values));
		if (!problem) return null;
		const field = Parts.types[type].values.find((item) => Object.hasOwn(values, item.key) && !(values[item.key] >= item.min && values[item.key] <= item.max));
		return field && cautions[field.key] ? problem + ' ' + cautions[field.key] : problem;
	}

	// Notes on the words that start like a number but are no value and no type's term.
	static #notes(tokens) {
		const notes = [];
		for (const token of tokens) {
			if (token.value || !/^[+-]?\.?\d/.test(token.text)) continue;
			let known = false;
			for (const type of this.types()) {
				known = this.#match_word(token.normal, this.#terms_of(type));
				if (known) break;
			}
			if (known) continue;
			notes.push('“' + token.text + "” is not a value it can read. " + this.#why(token.text));
		}
		return notes;
	}

	// Why a word that starts like a number is no value (Units.read): as a field of the unit whose symbol it has would say (3V3 as volts), else as a field with no unit.
	static #why(text) {
		let unit = "none";
		for (const item of this.#field_units()) {
			if (!Units.symbols[item] || !text.includes(Units.symbols[item])) continue;
			unit = item;
			break;
		}
		return Units.read(text, unit).problem;
	}
}
