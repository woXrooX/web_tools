/*
	circuit_simulator: a dense real matrix and its linear solve, for the analog engine (level 1).

	Solve: LU decomposition with partial pivoting, then one step of iterative refinement.
	Source: G. H. Golub, C. F. Van Loan, Matrix Computations, 4th edition, 2013: algorithm 3.4.1 (Gaussian elimination
	with partial pivoting) and section 3.5.3 (iterative refinement).

	A pivot smaller in magnitude than pivot_tolerance means the equations have no unique solution. The default is
	ngspice's PIVTOL, 1e-13 (ngspice user's manual, .options). GMIN (1e-12 S) stays above it, as in SPICE.
	A gain in the circuit can make a pivot that small and still real: two comparators of gain 1000, as the TLC555's model
	has, scale the last one by a millionth. ngspice takes it then (Sparse 1.3, spfactor.c, SearchEntireMatrix:
	spSMALL_PIVOT, a warning; KLU refuses only an exact zero). solve does too when its caller allows small pivots: one is
	real when it is more than small_pivot times the terms it is the sum of. In double precision, what is left of terms that
	cancel is near 1e-16 of them, so such a pivot has at least six digits.
	A circuit of a chip's transistors (roadmap step 9.9) has nodes that only hang on what leaks through one that is off,
	1e-14 S in the cold, or on a GMIN that is set lower than SPICE's. With faint set (Engine.js) a pivot is therefore real at
	every solve, however small, when it is more than rounding times its terms. KLU, ngspice's solver, would take what
	rounding leaves as well.
	Where such nets hang together by a channel of 10 mS, the last digit of that number alone is worth 1e-18 S, a thousandth of a GMIN of 1 fS, so they come out some millivolts off, and one step of refinement, which rounds as the solve does, doesn't
	mend it. Where lost is given, what rounding took from each number of the equations (Terms.js, Engine's #load), the refinement works out what is left of them with twice the digits (take_away), and goes on until no unknown moves any more, refinements
	times at most. The voltages are right to their last digit then, as long as the factors are right in their first ones (J. Demmel, Y. Hida, W. Kahan, X. S. Li, S. Mukherjee, E. J. Riedy, Error bounds from extra-precise iterative refinement, ACM
	Transactions on Mathematical Software 32(2), 2006).

	A solution can have numbers that are too large to be written: in a row of hundreds of gates that all stand near their thresholds, each amplifies the one before it. The equations count as without a solution then, unless most is set: each
	unknown is held within ±most as it comes out, so that what is worked out from it stays a number, and held says so, as these numbers solve nothing. Newton-Raphson meets such equations on its way to an operating point, and only the
	direction of such a voltage matters to it, as a transistor moves no further in an iteration than its limits let it (Devices.js; roadmap step 9.8).

	Dense storage costs n^2 numbers and O(n^3) operations per solve. The engine solves with the sparse LU of Sparse.js;
	this dense LU is the reference the validation tests compare it with (Engine option solver: "dense", group "Solver"),
	and Tests/bench.js times it with the argument dense.
*/
class Matrix {
	/////////////////////////// Static

	/////////// Variables

	static pivot_tolerance = 1e-13;
	static small_pivot = 1e-10;
	static rounding = 1e-15;
	static refinements = 5;

	// A number times this, and what is left of it, are the two halves of its digits (T. J. Dekker, A floating-point technique for extending the available precision, Numerische Mathematik 18, 1971).
	static #halves = 2 ** 27 + 1;


	/////////// APIs

	// Whether a pivot below PIVTOL is taken (see the header): its magnitude, and those of its terms together; small and faint as solve goes by them.
	static takes(pivot, terms, small, faint) {
		return (small || faint) && pivot > (faint ? this.rounding : this.small_pivot) * terms;
	}

	// Takes entry times value from left[row], and what rounding takes from both goes to rest[row], so that the two together are as exact as if they had been worked out with twice the digits (T. Ogita, S. M. Rump, S. Oishi, Accurate sum and dot product,
	// SIAM Journal on Scientific Computing 26(6), 2005, algorithm Dot2). lost: what rounding took from the entry.
	static take_away(left, rest, row, entry, lost, value) {
		const product = entry * value;
		const entry_scaled = this.#halves * entry;
		const entry_high = entry_scaled - (entry_scaled - entry);
		const entry_low = entry - entry_high;
		const value_scaled = this.#halves * value;
		const value_high = value_scaled - (value_scaled - value);
		const value_low = value - value_high;
		const of_product = entry_low * value_low - (((product - entry_high * value_high) - entry_low * value_high) - entry_high * value_low);
		const before = left[row];
		const difference = before - product;
		const taken = before - difference;
		const of_difference = (before - (difference + taken)) + (taken - product);
		rest[row] += of_difference - of_product - lost * value;
		left[row] = difference;
	}

	// Whether a step of the refinement moved an unknown by more than its last digits, or those of a trillionth of a volt or an ampere where it is less.
	static moves(x, correction) {
		for (let row = 0; row < x.length; row++) if (Math.abs(correction[row]) > this.rounding * (Math.abs(x[row]) + 1e-12)) return true;
		return false;
	}


	/////////////////////////// Object

	/////////// Variables

	size = 0;
	// As Sparse has them: the matrix's values, row after row, and from the place right on the right-hand side, in one array.
	sums = null;
	right = 0;
	values = null;
	rhs = null;
	// Factorizations, all of them with pivoting.
	factors = 0;
	// How large an unknown may come out where it would be too large to be written (see the header), and whether the last solve held one there.
	most = Infinity;
	held = false;
	// Whether every pivot that is more than what rounding leaves is taken, at every solve; and what rounding took from each number of sums, where the solution is refined with twice the digits, or null.
	faint = false;
	lost = null;

	#lu = null;
	#order = null;
	#residual = null;
	#correction = null;
	#rest = null;


	/////////// APIs

	constructor(size) {
		this.size = size;
		this.right = size * size;
		this.sums = new Float64Array(this.right + size);
		this.values = this.sums.subarray(0, this.right);
		this.rhs = this.sums.subarray(this.right);
		this.#lu = new Float64Array(size * size);
		this.#order = new Int32Array(size);
		this.#residual = new Float64Array(size);
		this.#correction = new Float64Array(size);
	}

	clear() {
		this.sums.fill(0);
	}

	slot(row, column) {
		return row * this.size + column;
	}

	add(row, column, value) {
		this.values[row * this.size + column] += value;
	}

	get(row, column) {
		return this.values[row * this.size + column];
	}

	// out = A x
	multiply(x, out) {
		const size = this.size;
		for (let row = 0; row < size; row++) {
			let sum = 0;
			const base = row * size;
			for (let column = 0; column < size; column++) sum += this.values[base + column] * x[column];
			out[row] = sum;
		}
		return out;
	}

	// What x leaves of each equation, left = rhs - A x, and how large the terms are that it is the sum of, sizes = |rhs| + |A| |x|.
	remainder(rhs, x, left, sizes) {
		const size = this.size;
		for (let row = 0; row < size; row++) {
			left[row] = rhs[row];
			sizes[row] = Math.abs(rhs[row]);
			const base = row * size;
			for (let column = 0; column < size; column++) {
				const term = this.values[base + column] * x[column];
				left[row] -= term;
				sizes[row] += Math.abs(term);
			}
		}
	}

	/*
		Solves A x = rhs into x. Returns null on success, or the index of the unknown whose pivot was too small
		(the equations have no unique solution there). A is left unchanged. small: take small pivots that are real (see
		the header).
	*/
	solve(rhs, x, small = false) {
		this.held = false;
		const singular = this.#factor(small);
		if (singular !== null) return singular;
		this.factors++;
		this.#substitute(rhs, x);
		if (this.lost !== null) this.#refine(rhs, x);
		else {
			// One step of iterative refinement: r = rhs - A x, then x += A^-1 r.
			this.multiply(x, this.#residual);
			for (let row = 0; row < this.size; row++) this.#residual[row] = rhs[row] - this.#residual[row];
			this.#substitute(this.#residual, this.#correction);
			for (let row = 0; row < this.size; row++) x[row] += this.#correction[row];
		}
		for (let row = 0; row < this.size; row++)
			if (!Number.isFinite(x[row])) return this.most === Infinity ? row : this.#hold(rhs, x);
		return null;
	}

	// As Sparse has them: a dense matrix keeps no pivots from one solve to the next.
	keep() {
		return { factors: this.factors };
	}

	restore({ factors }) {
		this.factors = factors;
	}

	// The counts Sparse.stats gives, where a dense matrix has them: it stores every entry, in one block.
	get stats() {
		return { nonzeros: null, factor_nonzeros: null, fill_ins: null, blocks: 1, largest_block: this.size, factors: this.factors, refactors: 0 };
	}

	// The memory the matrix and its factors hold, in bytes.
	get bytes() {
		let bytes = 0;
		for (const array of [this.sums, this.lost, this.#lu, this.#order, this.#residual, this.#correction, this.#rest])
			if (array) bytes += array.byteLength;
		return bytes;
	}


	/////////// Helpers

	// Refines a solution with twice the digits (see the header).
	#refine(rhs, x) {
		if (this.#rest === null) this.#rest = new Float64Array(this.size);
		const residual = this.#residual;
		for (let step = 0; step < Matrix.refinements; step++) {
			residual.set(rhs);
			for (let row = 0; row < this.size; row++) this.#rest[row] = this.lost[this.right + row];
			for (let row = 0; row < this.size; row++)
				for (let column = 0; column < this.size; column++) Matrix.take_away(residual, this.#rest, row, this.values[this.slot(row, column)], this.lost[this.slot(row, column)], x[column]);
			for (let row = 0; row < this.size; row++) residual[row] += this.#rest[row];
			this.#substitute(residual, this.#correction);
			const moves = Matrix.moves(x, this.#correction);
			for (let row = 0; row < this.size; row++) x[row] += this.#correction[row];
			if (!moves) break;
		}
	}

	// LU with partial pivoting into #lu, row order into #order. Returns null, or the column whose pivot is too small.
	#factor(small) {
		const size = this.size;
		const lu = this.#lu;
		lu.set(this.values);
		for (let row = 0; row < size; row++) this.#order[row] = row;
		for (let column = 0; column < size; column++) {
			let best = column;
			let best_value = Math.abs(lu[column * size + column]);
			for (let row = column + 1; row < size; row++) {
				const value = Math.abs(lu[row * size + column]);
				if (value > best_value) {
					best = row;
					best_value = value;
				}
			}
			if (!(best_value >= Matrix.pivot_tolerance) && !Matrix.takes(best_value, this.#terms(best, column), small, this.faint)) return column;
			if (best !== column) {
				for (let k = 0; k < size; k++) {
					const swap = lu[column * size + k];
					lu[column * size + k] = lu[best * size + k];
					lu[best * size + k] = swap;
				}
				const swap = this.#order[column];
				this.#order[column] = this.#order[best];
				this.#order[best] = swap;
			}
			const pivot = lu[column * size + column];
			for (let row = column + 1; row < size; row++) {
				const factor = lu[row * size + column] / pivot;
				if (factor === 0) continue;
				lu[row * size + column] = factor;
				for (let k = column + 1; k < size; k++) lu[row * size + k] -= factor * lu[column * size + k];
			}
		}
		return null;
	}

	// The sum of the magnitudes of the terms that a candidate for a column's pivot is made of.
	#terms(row, column) {
		const size = this.size;
		let sum = Math.abs(this.values[this.#order[row] * size + column]);
		for (let k = 0; k < column; k++) sum += Math.abs(this.#lu[row * size + k] * this.#lu[k * size + column]);
		return sum;
	}

	// Forward and back substitution with the stored factors: L U x = P rhs.
	#substitute(rhs, x, most = Infinity) {
		const size = this.size;
		const lu = this.#lu;
		for (let row = 0; row < size; row++) {
			let sum = rhs[this.#order[row]];
			for (let k = 0; k < row; k++) sum -= lu[row * size + k] * x[k];
			x[row] = sum;
		}
		for (let row = size - 1; row >= 0; row--) {
			let sum = x[row];
			for (let k = row + 1; k < size; k++) sum -= lu[row * size + k] * x[k];
			x[row] = Math.max(-most, Math.min(most, sum / lu[row * size + row]));
		}
	}

	// Solves once more, with every unknown held within ±most. Returns null, or an unknown that is no number even so, as where the right-hand side has none.
	#hold(rhs, x) {
		this.held = true;
		this.#substitute(rhs, x, this.most);
		for (let row = 0; row < this.size; row++)
			if (!Number.isFinite(x[row])) return row;
		return null;
	}
}
