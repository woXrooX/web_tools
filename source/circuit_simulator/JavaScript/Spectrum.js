/*
	circuit_simulator: the screen color of light of one wavelength, for drawing a glowing LED.

	Light of a single wavelength lies outside what an sRGB screen can show, so the drawn color keeps its hue and gives up
	saturation, the way CIE colorimetry defines hue:
	1. CIE 1931 2° color matching functions at the wavelength, by the multi-lobe fit of C. Wyman, P.-P. Sloan, P. Shirley, "Simple Analytic Approximations to the CIE XYZ Color Matching Functions", Journal of Computer Graphics Techniques 2(2), 2013, equation 4 and table 1 (1931 observer). Its error is below the spread of the observers behind the CIE data.
	2. Its CIELAB hue angle, with the D65 white of sRGB (CIE 15:2004, Colorimetry).
	3. The most saturated sRGB color with that same hue: the cusp of the sRGB gamut at that hue, found by searching lightness and chroma in CIELAB. XYZ to linear sRGB with the matrix of IEC 61966-2-1, then its transfer function.
	The drawn glow is an approximation of the light's color; its brightness comes from the computed current (Parts.js).
	An LED datasheet gives the dominant wavelength, which is what this uses.
*/
class Spectrum {
	/////////////////////////// Static

	/////////// Variables

	// Table 1 of Wyman, Sloan, Shirley (2013): amplitude, center (nm), inverse width below and above the center.
	static #lobes = {
		x: [[0.362, 442.0, 0.0624, 0.0374], [1.056, 599.8, 0.0264, 0.0323], [-0.065, 501.1, 0.0490, 0.0382]],
		y: [[0.821, 568.8, 0.0213, 0.0247], [0.286, 530.9, 0.0613, 0.0322]],
		z: [[1.217, 437.0, 0.0845, 0.0278], [0.681, 459.0, 0.0385, 0.0725]]
	};

	// XYZ to linear sRGB, IEC 61966-2-1.
	static #matrix = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]];

	// D65 white point of sRGB, normalized to Y = 1 (IEC 61966-2-1).
	static #white = [0.9505, 1, 1.0890];

	static #cache = new Map();


	/////////// APIs

	// "#rrggbb" for light of a wavelength in metres.
	static color(wavelength) {
		if (this.#cache.has(wavelength)) return this.#cache.get(wavelength);
		const nanometres = wavelength * 1e9;
		const lab = this.#lab([this.#fit('x', nanometres), this.#fit('y', nanometres), this.#fit('z', nanometres)]);
		const hue = Math.atan2(lab[2], lab[1]);
		let best = null;
		for (let lightness = 5; lightness <= 95; lightness += 0.5) {
			let low = 0;
			let high = 200;
			for (let iteration = 0; iteration < 30; iteration++) {
				const middle = (low + high) / 2;
				if (this.#inside(lightness, middle, hue)) low = middle;
				else high = middle;
			}
			if (!best || low > best.chroma) best = { lightness: lightness, chroma: low };
		}
		const rgb = this.#rgb(best.lightness, best.chroma, hue);
		const hex = '#' + rgb.map((channel) => Math.round(this.#encode(Math.min(1, Math.max(0, channel))) * 255).toString(16).padStart(2, '0')).join('');
		this.#cache.set(wavelength, hex);
		return hex;
	}

	/*
		"#rrggbb" for light of a chromaticity, [x, y] of CIE 1931, as bright as sRGB shows it (roadmap step 4.5: a white
		LED's). Its XYZ at Y = 1 is (x / y, 1, (1 − x − y) / y); scaled so that its largest channel is full. One outside
		sRGB's colors would be cut at 0; a white is inside.
	*/
	static chromaticity([x, y]) {
		const xyz = [x / y, 1, (1 - x - y) / y];
		const rgb = [];
		for (const row of this.#matrix) rgb.push(row[0] * xyz[0] + row[1] * xyz[1] + row[2] * xyz[2]);
		const largest = Math.max(...rgb);
		let hex = '#';
		for (const channel of rgb) hex += Math.round(this.#encode(Math.max(0, channel / largest)) * 255).toString(16).padStart(2, '0');
		return hex;
	}


	/////////// Helpers

	static #fit(axis, nanometres) {
		let sum = 0;
		for (const [amplitude, center, below, above] of this.#lobes[axis]) {
			const t = (nanometres - center) * (nanometres < center ? below : above);
			sum += amplitude * Math.exp(-0.5 * t * t);
		}
		return sum;
	}

	// CIELAB of an XYZ color (CIE 15:2004), relative to the D65 white.
	static #lab(xyz) {
		const f = (t) => t > Math.pow(6 / 29, 3) ? Math.cbrt(t) : t / (3 * Math.pow(6 / 29, 2)) + 4 / 29;
		const fx = f(xyz[0] / this.#white[0]);
		const fy = f(xyz[1] / this.#white[1]);
		const fz = f(xyz[2] / this.#white[2]);
		return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
	}

	// Linear sRGB of a CIELAB color given as lightness, chroma and hue angle.
	static #rgb(lightness, chroma, hue) {
		const inverse = (t) => t > 6 / 29 ? t * t * t : 3 * Math.pow(6 / 29, 2) * (t - 4 / 29);
		const fy = (lightness + 16) / 116;
		const fx = fy + chroma * Math.cos(hue) / 500;
		const fz = fy - chroma * Math.sin(hue) / 200;
		const xyz = [this.#white[0] * inverse(fx), this.#white[1] * inverse(fy), this.#white[2] * inverse(fz)];
		return this.#matrix.map((row) => row[0] * xyz[0] + row[1] * xyz[1] + row[2] * xyz[2]);
	}

	static #inside(lightness, chroma, hue) {
		return this.#rgb(lightness, chroma, hue).every((channel) => channel >= 0 && channel <= 1);
	}

	// The sRGB transfer function (IEC 61966-2-1).
	static #encode(linear) {
		if (linear <= 0.0031308) return 12.92 * linear;
		return 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;
	}
}
