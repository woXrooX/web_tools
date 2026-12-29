/*
	circuit_simulator: draws the bodies of parts as the real ones look from above (roadmap step 5.2). Bench.js puts each in its place.

	Each body is drawn in a frame of its own: millimetres, its middle at 0, 0, and x along its leads, from the first to the second for
	a part with bent leads, or the way it lies unturned for a package (Packages.js, which gives every size and its source).

	Colours. These show physical objects, not the interface, so they are the parts' own and no tokens of core.css (AGENTS.md records the
	exception). What a source gives: a resistor's bands (Bands.js, IEC 60062); an electrolytic capacitor's black sleeve with its light
	stripe at the − lead (Nichicon UVR); the black epoxy of a ceramic one (Vishay K); a diode's band at its cathode; an LED's clear or diffused
	lens, and its light by its wavelength or chromaticity (Spectrum.js); the slide switch's grey frame and red actuator (Würth WS-SLTV).
	Every other colour is only the usual one of such a part. A block's box or chip has its edge in the color that somebody gave its border (Blocks.js), as a line of paint around it (#edge).

	What moves: a push button's plunger, down while it is held; the slide switch's actuator, which travels 1.6 mm (WS-SLTV) and is
	drawn on the side of the pin that its middle one is connected to; and the knob, which turns 280° from end to end (Bourns 3386, nominal), clockwise toward end 3.
	A motor's shaft turns as it is computed to, as far as the screen can follow (Shafts.js), with a strip of tape on it to see it by.
	An LED glows with its computed current as its symbol does (Parts.glow). A damaged part (roadmap step 5.3) is scorched and cracked.
*/
class Bodies {
	/////////////////////////// Static

	/////////// Variables

	// How far a knob turns from end to end, in degrees (Bourns, 3386: "Adjustment Angle 280° nom."), and its radius in mm, as drawn.
	static knob_angle = 280;
	static knob_radius = 3.3;

	// The parts' own colours (see the header).
	static #paint = {
		edge: "rgba(0, 0, 0, 0.5)", shine: "rgba(255, 255, 255, 0.22)", shade: "rgba(0, 0, 0, 0.28)",
		metal: "#b9bdc2", metal_dark: "#83888e", metal_light: "#dfe2e5", gold: "#d2ab4c",
		plastic: "#26272b", plastic_light: "#3a3c42", print: "#c6cad0",
		film: "#d8b587", glass: "#cc6c40", epoxy: "#2a292b", sleeve: "#1c1d20", stripe: "#e6e8ea", ferrite: "#2d2e33",
		blue: "#2c5fae", rotor: "#ebe7dc", grey: "#8f949b", red: "#c43a33", board: "#1f5b3e", phosphor: "#e8d77a", clear: "#e9eef2",
		panel: "#2a2d35", panel_edge: "#555b67", screen: "#0b0c0f"
	};

	// The drawing of each kind of body (Packages.types[type].kind), given (context, form, part, state).
	static #kinds = {
		resistor: (...given) => Bodies.#resistor(...given),
		ceramic: (...given) => Bodies.#ceramic(...given),
		can: (...given) => Bodies.#can(...given),
		drum: (...given) => Bodies.#drum(...given),
		crystal: (...given) => Bodies.#crystal(...given),
		glass_diode: (...given) => Bodies.#diode(...given),
		plastic_diode: (...given) => Bodies.#diode(...given),
		led: (...given) => Bodies.#led(...given),
		led_adapter: (...given) => Bodies.#adapter(...given),
		to_92: (...given) => Bodies.#to_92(...given),
		to_18: (...given) => Bodies.#to_18(...given),
		to_220: (...given) => Bodies.#to_220(...given),
		dip: (...given) => Bodies.#dip(...given),
		relay: (...given) => Bodies.#relay(...given),
		transformer: (...given) => Bodies.#transformer(...given),
		tactile: (...given) => Bodies.#tactile(...given),
		trimmer: (...given) => Bodies.#trimmer(...given),
		knob: (...given) => Bodies.#knob(...given),
		slide: (...given) => Bodies.#slide(...given),
		battery: (...given) => Bodies.#battery(...given),
		motor: (...given) => Bodies.#motor(...given),
		box: (...given) => Bodies.#box(...given)
	};


	/////////// APIs

	/*
		Draws a part's body, the context in its frame (see the header). state: { flat, reading, damaged, detail }: flat, false for a part that
		stands on end; reading, its live reading or null; damaged, whether it is; detail, the pixels of a millimetre, below
		which small print is left out.
	*/
	static draw(context, part, state) {
		const entry = Packages.of(part);
		const form = Packages.form(part);
		context.save();
		context.lineJoin = "round";
		context.lineCap = "butt";
		context.lineWidth = 0.18;
		context.strokeStyle = this.#paint.edge;
		if (!state.flat) this.#standing(context, form, part, entry.kind);
		else this.#kinds[entry.kind](context, form, part, state);
		if (state.damaged) this.#scorch(context, entry.mount === "bent" ? [form.length, form.diameter] : [form.width, form.height]);
		context.restore();
	}

	// The outline of a part's body in its frame, grown by some mm all round, as the context's present path: for what is selected or under the pointer, and hit tests.
	static outline(context, part, flat, grow) {
		const entry = Packages.of(part);
		const form = Packages.form(part);
		const width = entry.mount === "bent" ? form.length : form.width;
		const height = entry.mount === "bent" ? form.diameter : form.height;
		context.beginPath();
		if (!flat) context.arc(0, 0, form.diameter / 2 + grow, 0, 2 * Math.PI);
		else if (["can", "drum", "crystal", "led", "to_18", "motor"].includes(entry.kind) || entry.look === "coin") context.arc(0, 0, width / 2 + grow, 0, 2 * Math.PI);
		else if (entry.kind === "led_adapter") this.#rounded(context, -2.5 - grow, -1.7 - grow, 5 + 2 * grow, 3.4 + 2 * grow, 0.4 + grow);
		else this.#rounded(context, -width / 2 - grow, -height / 2 - grow, width + 2 * grow, height + 2 * grow, 0.4 + grow);
	}

	// Which way a knob points at a wiper's place in percent: radians clockwise from straight up.
	static knob_turn(position) {
		return (position / 100 - 0.5) * this.knob_angle * Math.PI / 180;
	}

	// The insulation of a jumper (Breadboard.jumper_colors): { fill, edge }.
	static wire_color(name) {
		const fills = { red: "#cf3b32", black: "#2f3136", yellow: "#e7c23d", green: "#3f9d58", blue: "#3b74cf", white: "#eef0f1", orange: "#e2832f", brown: "#7e5434", violet: "#8757b4", grey: "#8d939b" };
		return { fill: fills[name], edge: name === "black" ? "#6a6f77" : "rgba(0, 0, 0, 0.55)" };
	}


	/////////// Helpers

	// ---- parts with bent leads ----

	// Yageo's CFR: its ends, over the caps, thicker than its middle, and its bands from lead 1 to lead 2, the last one apart.
	static #resistor(context, form, part) {
		const [length, diameter] = [form.length, form.diameter];
		const cap = length * 0.24;
		const waist = diameter * 0.41;
		const half = length / 2;
		context.beginPath();
		context.moveTo(-half + 0.3 * diameter, -diameter / 2);
		context.lineTo(-half + cap, -diameter / 2);
		context.quadraticCurveTo(-half + cap * 1.25, -waist, -half + cap * 1.6, -waist);
		context.lineTo(half - cap * 1.6, -waist);
		context.quadraticCurveTo(half - cap * 1.25, -waist, half - cap, -diameter / 2);
		context.lineTo(half - 0.3 * diameter, -diameter / 2);
		context.quadraticCurveTo(half, -diameter / 2, half, 0);
		context.quadraticCurveTo(half, diameter / 2, half - 0.3 * diameter, diameter / 2);
		context.lineTo(half - cap, diameter / 2);
		context.quadraticCurveTo(half - cap * 1.25, waist, half - cap * 1.6, waist);
		context.lineTo(-half + cap * 1.6, waist);
		context.quadraticCurveTo(-half + cap * 1.25, waist, -half + cap, diameter / 2);
		context.lineTo(-half + 0.3 * diameter, diameter / 2);
		context.quadraticCurveTo(-half, diameter / 2, -half, 0);
		context.quadraticCurveTo(-half, -diameter / 2, -half + 0.3 * diameter, -diameter / 2);
		context.closePath();
		context.fillStyle = this.#paint.film;
		context.fill();
		const code = Bands.code(part.values.resistance, Number(part.values.tolerance));
		if (code) {
			context.save();
			context.clip();
			const places = this.#band_places(code);
			for (let index = 0; index < code.colors.length; index++) {
				// The tolerance band is the wider one, at least 1.5 times (IEC 60062, clause 3).
				const width = code.toleranced && index === code.colors.length - 1 ? 0.135 : 0.09;
				context.fillStyle = Bands.shades[code.colors[index]];
				context.fillRect((places[index] - width / 2) * length, -diameter, width * length, 2 * diameter);
			}
			context.restore();
		}
		this.#round_shading(context, -half, length, diameter);
		context.stroke();
	}

	// Where each band lies along the body, as a share of its length from its middle: the tolerance's apart from the others.
	static #band_places(code) {
		const places = [];
		const values = code.colors.length - (code.toleranced ? 1 : 0);
		const step = values > 3 ? 0.155 : 0.18;
		for (let index = 0; index < values; index++) places.push(-0.375 + index * step);
		if (code.toleranced) places.push(0.36);
		return places;
	}

	static #ceramic(context, form) {
		this.#rounded(context, -form.length / 2, -form.diameter / 2, form.length, form.diameter, form.diameter * 0.45);
		context.fillStyle = this.#paint.epoxy;
		context.fill();
		this.#round_shading(context, -form.length / 2, form.length, form.diameter);
		context.stroke();
	}

	// From above: the aluminium top inside the black sleeve, whose light stripe is at the − lead, x above 0.
	static #can(context, form) {
		const radius = form.diameter / 2;
		context.beginPath();
		context.arc(0, 0, radius, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.sleeve;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(0, 0, radius, -0.62, 0.62);
		context.arc(0, 0, radius * 0.8, 0.62, -0.62, true);
		context.closePath();
		context.fillStyle = this.#paint.stripe;
		context.fill();
		context.fillStyle = this.#paint.sleeve;
		context.fillRect(radius * 0.86, -radius * 0.16, radius * 0.08, radius * 0.32);
		const top = context.createLinearGradient(-radius, -radius, radius, radius);
		top.addColorStop(0, this.#paint.metal_light);
		top.addColorStop(1, this.#paint.metal_dark);
		context.beginPath();
		context.arc(0, 0, radius * 0.8, 0, 2 * Math.PI);
		context.fillStyle = top;
		context.fill();
		// The vent: a cross scored in the top, which opens when the can fails.
		context.strokeStyle = "rgba(0, 0, 0, 0.3)";
		context.lineWidth = radius * 0.05;
		context.beginPath();
		context.moveTo(-radius * 0.45, 0);
		context.lineTo(radius * 0.45, 0);
		context.moveTo(0, -radius * 0.45);
		context.lineTo(0, radius * 0.45);
		context.stroke();
	}

	static #drum(context, form) {
		const radius = form.diameter / 2;
		context.beginPath();
		context.arc(0, 0, radius, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.ferrite;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(0, 0, radius * 0.72, 0, 2 * Math.PI);
		context.strokeStyle = this.#paint.shine;
		context.lineWidth = radius * 0.08;
		context.stroke();
		context.beginPath();
		context.arc(0, 0, radius * 0.16, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.shade;
		context.fill();
	}

	// A crystal's metal can, from its end.
	static #crystal(context, form) {
		const radius = form.diameter / 2;
		const top = context.createLinearGradient(-radius, -radius, radius, radius);
		top.addColorStop(0, this.#paint.metal_light);
		top.addColorStop(1, this.#paint.metal_dark);
		context.beginPath();
		context.arc(0, 0, radius, 0, 2 * Math.PI);
		context.fillStyle = top;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(0, 0, radius * 0.7, 0, 2 * Math.PI);
		context.strokeStyle = this.#paint.shade;
		context.stroke();
	}

	// A diode's body, glass or plastic, with its band at the cathode, lead 2.
	static #diode(context, form, part) {
		const glass = Packages.of(part).kind === "glass_diode";
		const [length, diameter] = [form.length, form.diameter];
		this.#rounded(context, -length / 2, -diameter / 2, length, diameter, glass ? diameter * 0.4 : diameter * 0.12);
		context.fillStyle = glass ? this.#paint.glass : this.#paint.plastic;
		context.fill();
		context.save();
		context.clip();
		if (glass) {
			// The metal at both ends of the glass, and the leads that meet at the chip in its middle.
			context.fillStyle = this.#paint.metal_dark;
			context.globalAlpha = 0.55;
			context.fillRect(-length / 2, -diameter * 0.22, length * 0.44, diameter * 0.44);
			context.fillRect(length * 0.06, -diameter * 0.22, length * 0.44, diameter * 0.44);
			context.globalAlpha = 1;
		}
		context.fillStyle = glass ? "#17181a" : this.#paint.stripe;
		context.fillRect(length * 0.27, -diameter, length * 0.13, 2 * diameter);
		context.restore();
		this.#round_shading(context, -length / 2, length, diameter);
		context.stroke();
	}

	// An LED from above: the flange, flat at the cathode, lead 2, and the lens, with the cup that holds the chip in its middle.
	static #led(context, form, part, state) {
		const flange = form.flange / 2;
		const lens = form.diameter / 2;
		const flat = Math.acos(lens / flange);
		const light = this.#light(part, state);
		const tint = form.lens === "diffused" ? light.color : this.#paint.clear;
		context.beginPath();
		context.arc(0, 0, flange, flat, 2 * Math.PI - flat);
		context.closePath();
		context.fillStyle = tint;
		context.globalAlpha = 0.9;
		context.fill();
		context.globalAlpha = 1;
		context.fillStyle = this.#paint.shade;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(0, 0, lens * 0.94, 0, 2 * Math.PI);
		context.fillStyle = tint;
		context.fill();
		context.stroke();
		if (form.lens !== "diffused") {
			context.beginPath();
			context.arc(lens * 0.12, 0, lens * 0.4, 0, 2 * Math.PI);
			context.fillStyle = this.#paint.metal;
			context.fill();
			context.beginPath();
			context.arc(lens * 0.12, 0, lens * 0.16, 0, 2 * Math.PI);
			context.fillStyle = light.color;
			context.fill();
		}
		this.#glow(context, light, lens);
		context.beginPath();
		context.arc(-lens * 0.34, -lens * 0.38, lens * 0.2, 0, 2 * Math.PI);
		context.fillStyle = "rgba(255, 255, 255, 0.4)";
		context.fill();
	}

	// The white LED, a surface-mount part, on a small adapter with two pins; the line is at its cathode.
	static #adapter(context, form, part, state) {
		this.#rounded(context, -2.5, -1.7, 5, 3.4, 0.4);
		context.fillStyle = this.#paint.board;
		context.fill();
		context.stroke();
		for (const x of [-1.27, 1.27]) {
			context.beginPath();
			context.arc(x, 0.8, 0.6, 0, 2 * Math.PI);
			context.fillStyle = this.#paint.gold;
			context.fill();
		}
		context.fillStyle = this.#paint.metal;
		context.fillRect(-form.length / 2, -0.9 - form.diameter / 2, form.length, form.diameter);
		context.fillStyle = this.#paint.phosphor;
		context.fillRect(-form.length * 0.28, -0.9 - form.diameter / 2, form.length * 0.56, form.diameter);
		context.fillStyle = this.#paint.stripe;
		context.fillRect(form.length / 2 + 0.25, -1.35, 0.2, 0.9);
		context.save();
		context.translate(0, -0.9);
		this.#glow(context, this.#light(part, state), 1.6);
		context.restore();
	}

	// A part that stands on end over its first lead, as seen from above: its end, with its first band around it.
	static #standing(context, form, part, kind) {
		const radius = form.diameter / 2;
		const code = kind === "resistor" ? Bands.code(part.values.resistance, Number(part.values.tolerance)) : null;
		context.beginPath();
		context.arc(0, 0, radius, 0, 2 * Math.PI);
		context.fillStyle = kind === "resistor" ? this.#paint.film : kind === "glass_diode" ? this.#paint.glass : this.#paint.plastic;
		context.fill();
		context.stroke();
		if (code) {
			context.beginPath();
			context.arc(0, 0, radius * 0.78, 0, 2 * Math.PI);
			context.strokeStyle = Bands.shades[code.colors[code.colors.length - 1]];
			context.lineWidth = radius * 0.26;
			context.stroke();
		}
	}

	// ---- packages ----

	// Black plastic, flat at the bottom and round at the back.
	static #to_92(context, form) {
		const radius = form.width / 2;
		const middle = radius - form.height / 2;
		const flat = Math.asin(Math.min(1, (form.height / 2 - middle) / radius));
		context.beginPath();
		context.arc(0, middle, radius, Math.PI - flat, flat);
		context.closePath();
		context.fillStyle = this.#paint.plastic;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(0, middle, radius * 0.72, Math.PI * 1.15, Math.PI * 1.85);
		context.strokeStyle = this.#paint.shine;
		context.lineWidth = 0.3;
		context.stroke();
	}

	// A metal can with its tab beside the emitter, at the upper left.
	static #to_18(context, form) {
		context.save();
		context.rotate(-Math.PI / 4);
		context.fillStyle = this.#paint.metal;
		context.fillRect(-0.5, -form.width / 2 - 0.9, 1, 1.4);
		context.strokeRect(-0.5, -form.width / 2 - 0.9, 1, 1.4);
		context.restore();
		context.beginPath();
		context.arc(0, 0, form.width / 2, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.metal_dark;
		context.fill();
		context.stroke();
		const top = context.createLinearGradient(-form.height / 2, -form.height / 2, form.height / 2, form.height / 2);
		top.addColorStop(0, this.#paint.metal_light);
		top.addColorStop(1, this.#paint.metal);
		context.beginPath();
		context.arc(0, 0, form.height / 2, 0, 2 * Math.PI);
		context.fillStyle = top;
		context.fill();
		context.stroke();
	}

	// Standing up: its metal tab at the back, the plastic body in front of it.
	static #to_220(context, form, part, state) {
		const [left, top] = [-form.width / 2, -form.height / 2];
		context.fillStyle = this.#paint.metal;
		context.fillRect(left, top, form.width, 1.4);
		context.strokeRect(left, top, form.width, 1.4);
		this.#rounded(context, left, top + 1.3, form.width, form.height - 1.3, 0.3);
		context.fillStyle = this.#paint.plastic;
		context.fill();
		context.stroke();
		this.#print(context, this.#marking(part), 0, top + 1.3 + (form.height - 1.3) / 2, 1.5, state);
	}

	// A chip in a dual in-line package: the notch at its left end, the dot at pin 1, at the lower left, and its type.
	static #dip(context, form, part, state) {
		this.#two_rows(context, form, Packages.of(part).leads.length / 2, 1.2);
		this.#rounded(context, -form.width / 2, -form.height / 2, form.width, form.height, 0.35);
		context.fillStyle = this.#paint.plastic;
		context.fill();
		context.stroke();
		this.#edge(context, form, part, 0.35);
		context.beginPath();
		context.arc(-form.width / 2, 0, 0.9, -Math.PI / 2, Math.PI / 2);
		context.fillStyle = this.#paint.plastic_light;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(-form.width / 2 + 1.1, form.height / 2 - 1.1, 0.42, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.print;
		context.fill();
		this.#print(context, this.#marking(part), 0.4, 0, 1.7, state, this.#paint.print, form.width - 3.5);
	}

	// The pins of a package of two rows of count, each of a width, that come out of its sides.
	static #two_rows(context, form, count, width) {
		context.fillStyle = this.#paint.metal;
		for (let pin = 0; pin < count; pin++) {
			const x = (pin - (count - 1) / 2) * Packages.pitch;
			for (const side of [-1, 1]) {
				context.fillRect(x - width / 2, side > 0 ? form.height / 2 - 0.2 : -form.height / 2 - 0.95, width, 1.15);
				context.strokeRect(x - width / 2, side > 0 ? form.height / 2 - 0.2 : -form.height / 2 - 0.95, width, 1.15);
			}
		}
	}

	// A small transformer in its case, with the dot at pin 1, at the lower left.
	static #transformer(context, form, part, state) {
		this.#two_rows(context, form, Packages.of(part).leads.length / 2, form.lead[1]);
		this.#rounded(context, -form.width / 2, -form.height / 2, form.width, form.height, 0.5);
		context.fillStyle = this.#paint.epoxy;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(-form.width / 2 + 1.2, form.height / 2 - 1.2, 0.42, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.print;
		context.fill();
		this.#print(context, this.#marking(part), 0, 0, 1.5, state, this.#paint.print, form.width - 1.2);
	}

	static #relay(context, form, part, state) {
		this.#rounded(context, -form.width / 2, -form.height / 2, form.width, form.height, 0.5);
		context.fillStyle = this.#paint.plastic;
		context.fill();
		context.stroke();
		// The bar at the coil's end, as on the top of such relays: pins 1 and 16.
		context.fillStyle = this.#paint.print;
		context.fillRect(-form.width / 2 + 0.7, -form.height / 2 + 1.6, 0.35, form.height - 3.2);
		this.#print(context, this.#marking(part), 0, 0, 2, state);
	}

	// A push button under its metal frame, its round plunger in the middle.
	static #tactile(context, form, part) {
		context.fillStyle = this.#paint.metal;
		for (const x of [-Packages.pitch, Packages.pitch]) {
			for (const side of [-1, 1]) {
				context.fillRect(x - 0.35, side > 0 ? form.height / 2 - 0.2 : -form.height / 2 - 0.95, 0.7, 1.15);
				context.strokeRect(x - 0.35, side > 0 ? form.height / 2 - 0.2 : -form.height / 2 - 0.95, 0.7, 1.15);
			}
		}
		this.#rounded(context, -form.width / 2, -form.height / 2, form.width, form.height, 0.3);
		context.fillStyle = this.#paint.plastic;
		context.fill();
		context.stroke();
		this.#rounded(context, -form.width / 2 + 0.35, -form.height / 2 + 0.35, form.width - 0.7, form.height - 0.7, 0.4);
		context.fillStyle = this.#paint.metal;
		context.fill();
		for (const x of [-2.1, 2.1]) {
			for (const y of [-2.1, 2.1]) {
				context.beginPath();
				context.arc(x, y, 0.35, 0, 2 * Math.PI);
				context.fillStyle = this.#paint.metal_dark;
				context.fill();
			}
		}
		const pressed = Boolean(part.values.closed);
		context.beginPath();
		context.arc(0, 0, pressed ? 1.6 : 1.75, 0, 2 * Math.PI);
		context.fillStyle = pressed ? "#101114" : this.#paint.plastic_light;
		context.fill();
		context.strokeStyle = pressed ? this.#paint.edge : this.#paint.plastic;
		context.lineWidth = pressed ? 0.4 : 0.2;
		context.stroke();
	}

	// A trimmer with its screw beside pin 1, at the left.
	static #trimmer(context, form) {
		this.#rounded(context, -form.width / 2, -form.height / 2, form.width, form.height, 0.25);
		context.fillStyle = this.#paint.blue;
		context.fill();
		context.stroke();
		// Bourns' drawing: the screw's middle 0.955 mm left of pin 1 and 1.15 mm above it, 2.19 mm across.
		const x = -Packages.pitch - 0.955;
		context.beginPath();
		context.arc(x, -1.15, 1.095, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.gold;
		context.fill();
		context.stroke();
		context.beginPath();
		context.moveTo(x - 0.75, -1.15);
		context.lineTo(x + 0.75, -1.15);
		context.strokeStyle = this.#paint.edge;
		context.lineWidth = 0.35;
		context.stroke();
	}

	// A potentiometer with a round knob, whose line shows where its wiper is.
	static #knob(context, form, part) {
		this.#rounded(context, -form.width / 2, -form.height / 2, form.width, form.height, 0.4);
		context.fillStyle = this.#paint.blue;
		context.fill();
		context.stroke();
		// The two ends of its travel.
		context.strokeStyle = this.#paint.shine;
		context.lineWidth = 0.3;
		for (const end of [0, 100]) {
			const turn = this.knob_turn(end);
			context.beginPath();
			context.moveTo(Math.sin(turn) * 3.6, -Math.cos(turn) * 3.6);
			context.lineTo(Math.sin(turn) * 4.4, -Math.cos(turn) * 4.4);
			context.stroke();
		}
		context.beginPath();
		context.arc(0, 0, this.knob_radius, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.rotor;
		context.fill();
		context.strokeStyle = this.#paint.edge;
		context.lineWidth = 0.18;
		context.stroke();
		context.save();
		context.rotate(this.knob_turn(part.values.position));
		context.beginPath();
		context.moveTo(0, 0.4);
		context.lineTo(0, -this.knob_radius + 0.35);
		context.strokeStyle = this.#paint.plastic;
		context.lineWidth = 0.7;
		context.lineCap = "round";
		context.stroke();
		context.restore();
	}

	// The slide switch, its actuator over the pin that its middle one is connected to: 1.6 mm from side to side.
	static #slide(context, form, part) {
		this.#rounded(context, -form.width / 2, -form.height / 2, form.width, form.height, 0.25);
		context.fillStyle = this.#paint.grey;
		context.fill();
		context.stroke();
		context.fillStyle = this.#paint.shade;
		context.fillRect(-1.9, -0.75, 3.8, 1.5);
		context.fillStyle = this.#paint.red;
		context.fillRect(part.values.closed ? -1.8 : -0.2, -0.65, 2, 1.3);
		context.strokeRect(part.values.closed ? -1.8 : -0.2, -0.65, 2, 1.3);
	}

	// ---- what lies beside the board ----

	// Batteries by their look: an AA lying down, + at the right; a 9 V one with its two snaps at the right, + above; a coin cell, its + side up.
	static #battery(context, form, part, state) {
		const look = Packages.of(part).look;
		const [half, down] = [form.width / 2, form.height / 2];
		if (look === "coin") {
			const face = context.createLinearGradient(-half, -half, half, half);
			face.addColorStop(0, this.#paint.metal_light);
			face.addColorStop(1, this.#paint.metal_dark);
			context.beginPath();
			context.arc(0, 0, half, 0, 2 * Math.PI);
			context.fillStyle = face;
			context.fill();
			context.stroke();
			context.beginPath();
			context.arc(0, 0, half * 0.86, 0, 2 * Math.PI);
			context.strokeStyle = "rgba(0, 0, 0, 0.25)";
			context.stroke();
			this.#print(context, "CR2032", 0, -1, 2.6, state, "#3a3d42");
			this.#print(context, "+  3 V", 0, 3, 2.6, state, "#3a3d42");
			return;
		}
		if (look === "aa") {
			context.fillStyle = this.#paint.metal;
			context.fillRect(half - 1.4, -2.7, 1.4, 5.4);
			context.strokeRect(half - 1.4, -2.7, 1.4, 5.4);
			this.#rounded(context, -half, -down, form.width - 1.2, form.height, 0.8);
			context.fillStyle = this.#paint.sleeve;
			context.fill();
			context.save();
			context.clip();
			context.fillStyle = "#a9703f";
			context.fillRect(half - 13, -down, 13, form.height);
			context.restore();
			this.#round_shading(context, -half, form.width - 1.2, form.height);
			context.stroke();
			this.#print(context, "AA  1.5 V", -7, 0, 4.6, state);
			this.#print(context, '+', half - 6.5, 0, 7, state, this.#paint.sleeve);
			this.#print(context, '−', -half + 4, 0, 6, state);
			return;
		}
		this.#rounded(context, -half, -down, form.width - 2.6, form.height, 0.8);
		context.fillStyle = this.#paint.sleeve;
		context.fill();
		context.stroke();
		context.fillStyle = this.#paint.metal_dark;
		context.fillRect(half - 4, -down + 0.6, 1.4, form.height - 1.2);
		// The snaps, 12.7 mm apart, the wider one at −.
		for (const [y, wide] of [[-6.35, 5.4], [6.35, 7.6]]) {
			context.fillStyle = this.#paint.metal;
			context.fillRect(half - 2.6, y - wide / 2, 2.6, wide);
			context.strokeRect(half - 2.6, y - wide / 2, 2.6, wide);
		}
		this.#print(context, "9 V", -8, 0, 8.5, state);
		this.#print(context, '+', half - 8.5, -6.35, 6, state);
		this.#print(context, '−', half - 8.5, 6.35, 6, state);
	}

	// A motor from its shaft's end: its housing, its bearing, and its shaft with the strip of tape (Packages.js), which turns clockwise as it runs forwards; or where it turns too fast to be drawn, the ring that the tape blurs into.
	static #motor(context, form, part, state) {
		const radius = form.width / 2;
		const face = context.createLinearGradient(-radius, -radius, radius, radius);
		face.addColorStop(0, this.#paint.metal_light);
		face.addColorStop(1, this.#paint.metal_dark);
		context.beginPath();
		context.arc(0, 0, radius, 0, 2 * Math.PI);
		context.fillStyle = face;
		context.fill();
		context.stroke();
		context.beginPath();
		context.arc(0, 0, radius * 0.86, 0, 2 * Math.PI);
		context.strokeStyle = "rgba(0, 0, 0, 0.25)";
		context.stroke();
		context.beginPath();
		context.arc(0, 0, radius * 0.3, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.gold;
		context.fill();
		context.strokeStyle = this.#paint.edge;
		context.stroke();
		const view = state.reading ? state.reading.view : null;
		if (view && view.fast) {
			context.save();
			context.globalAlpha = 0.35;
			context.beginPath();
			context.arc(0, 0, radius * 0.72, 0, 2 * Math.PI);
			context.fillStyle = this.#paint.red;
			context.fill();
			context.restore();
		}
		else if (view) {
			context.save();
			context.rotate(view.angle);
			this.#rounded(context, -0.9, -radius * 0.72, 1.8, radius * 0.72 + 0.9, 0.2);
			context.fillStyle = this.#paint.red;
			context.fill();
			context.stroke();
			context.restore();
		}
		context.beginPath();
		context.arc(0, 0, form.shaft / 2, 0, 2 * Math.PI);
		context.fillStyle = this.#paint.metal_light;
		context.fill();
		context.stroke();
	}

	// A source or an instrument: its name, and on its screen what it shows (Parts.display; screen, LogicParts.js) or its value.
	static #box(context, form, part, state) {
		const [half, down] = [form.width / 2, form.height / 2];
		this.#rounded(context, -half, -down, form.width, form.height, 1.2);
		context.fillStyle = this.#paint.panel;
		context.fill();
		context.strokeStyle = this.#paint.panel_edge;
		context.lineWidth = 0.3;
		context.stroke();
		this.#edge(context, form, part, 1.2);
		const definition = Parts.types[part.type];
		this.#print(context, definition.label, 0, -down + 2.6, 2.1, state, this.#paint.print, form.width - 3);
		this.#rounded(context, -half + 2, -down + 4.6, form.width - 4, form.height - 6.8, 0.5);
		context.fillStyle = this.#paint.screen;
		context.fill();
		const shows = (definition.display ? Parts.display(part, state.reading) : definition.screen ? definition.screen(part, state.reading) : null) || Parts.caption(part);
		if (shows) this.#print(context, shows, 0, -down + 4.6 + (form.height - 6.8) / 2, 2.6, state, "#f2f4f6", form.width - 5.4);
	}

	// ---- shared ----

	// The edge of a block's body in the color of its border, if it has one, inside the body's own edge. radius: that of the body's corners.
	static #edge(context, form, part, radius) {
		const color = Blocks.color_of(part);
		if (!color) return;
		const half = 0.3;
		context.save();
		this.#rounded(context, half - form.width / 2, half - form.height / 2, form.width - 2 * half, form.height - 2 * half, Math.max(0, radius - half));
		context.strokeStyle = color;
		context.lineWidth = 2 * half;
		context.stroke();
		context.restore();
	}

	// What is printed on a chip or a transistor: the name of its type, from its label, a block's in full.
	static #marking(part) {
		const { label, block } = Parts.types[part.type];
		return block ? label : label.split(' ').pop();
	}

	// An LED's light, from its symbol's glow (Parts.js): { color, strength }.
	static #light(part, state) {
		for (const shape of Parts.types[part.type].symbol(part, state.reading))
			if (shape.glow) return { color: shape.color, strength: shape.strength };
		return { color: this.#paint.clear, strength: 0 };
	}

	// Light over a lens of a radius and around it, as strong as it glows: none at no current, the lens all in its colour from half its brightest on.
	static #glow(context, light, radius) {
		if (!(light.strength > 0)) return;
		context.save();
		context.globalAlpha = Math.min(1, 2 * light.strength);
		context.beginPath();
		context.arc(0, 0, radius * 0.94, 0, 2 * Math.PI);
		context.fillStyle = light.color;
		context.fill();
		context.globalAlpha = 0.75 * light.strength;
		const halo = context.createRadialGradient(0, 0, radius * 0.7, 0, 0, radius * 2.6);
		halo.addColorStop(0, light.color);
		halo.addColorStop(1, light.color + "00");
		context.fillStyle = halo;
		context.beginPath();
		context.arc(0, 0, radius * 2.6, 0, 2 * Math.PI);
		context.fill();
		context.globalAlpha = 0.6 * light.strength;
		context.beginPath();
		context.arc(0, 0, radius * 0.42, 0, 2 * Math.PI);
		context.fillStyle = "#ffffff";
		context.fill();
		context.restore();
	}

	// Light above and shade below, along a round body: over the present path, which stays.
	static #round_shading(context, left, length, diameter) {
		const shading = context.createLinearGradient(0, -diameter / 2, 0, diameter / 2);
		shading.addColorStop(0, "rgba(255, 255, 255, 0.05)");
		shading.addColorStop(0.28, "rgba(255, 255, 255, 0.3)");
		shading.addColorStop(0.5, "rgba(255, 255, 255, 0)");
		shading.addColorStop(1, "rgba(0, 0, 0, 0.35)");
		context.fillStyle = shading;
		context.fill();
	}

	// Print on a body, of a height in mm, its middle at x, y; not when it would be too small to read, and narrower when it would be wider than widest.
	static #print(context, text, x, y, height, state, color = this.#paint.print, widest = Infinity) {
		if (height * state.detail < 5) return;
		context.save();
		context.translate(x, y);
		// Fonts of a few hundredths of a pixel are not measured well, so the text is drawn large and scaled down.
		context.scale(0.05, 0.05);
		context.font = "600 " + height * 20 + "px " + Camera.fonts.mono;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.fillStyle = color;
		if (widest === Infinity) context.fillText(text, 0, 0);
		else context.fillText(text, 0, 0, widest * 20);
		context.restore();
	}

	// Burnt: a dark blot over the middle of a body of a size, and a crack across it.
	static #scorch(context, size) {
		const [width, height] = [size[0], Math.min(size[0], size[1])];
		context.save();
		for (const [x, y, radius] of [[0, 0, 0.55], [-0.24, 0.1, 0.4], [0.26, -0.12, 0.42], [0.1, 0.22, 0.36], [-0.12, -0.24, 0.34]]) {
			const blot = context.createRadialGradient(x * width, y * height, 0, x * width, y * height, radius * Math.max(height, width * 0.55));
			blot.addColorStop(0, "rgba(18, 10, 6, 0.85)");
			blot.addColorStop(1, "rgba(18, 10, 6, 0)");
			context.fillStyle = blot;
			context.beginPath();
			context.arc(x * width, y * height, radius * Math.max(height, width * 0.55), 0, 2 * Math.PI);
			context.fill();
		}
		context.beginPath();
		context.moveTo(-0.1 * width, -height / 2);
		context.lineTo(0.05 * width, -0.18 * height);
		context.lineTo(-0.06 * width, 0.08 * height);
		context.lineTo(0.12 * width, height / 2);
		context.strokeStyle = "#e9a25c";
		context.lineWidth = Math.max(0.16, height * 0.05);
		context.stroke();
		context.restore();
	}

	// A rectangle with round corners as the context's present path.
	static #rounded(context, left, top, width, height, radius) {
		context.beginPath();
		context.roundRect(left, top, width, height, Math.max(0, Math.min(radius, width / 2, height / 2)));
	}
}
