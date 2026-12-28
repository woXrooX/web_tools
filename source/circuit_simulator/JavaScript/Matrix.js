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

	#lu = null;
	#order = null;
	#residual = null;
	#correction = null;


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
		// One step of iterative refinement: r = rhs - A x, then x += A^-1 r.
		this.multiply(x, this.#residual);
		for (let row = 0; row < this.size; row++) this.#residual[row] = rhs[row] - this.#residual[row];
		this.#substitute(this.#residual, this.#correction);
		for (let row = 0; row < this.size; row++) x[row] += this.#correction[row];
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
		return this.sums.byteLength + this.#lu.byteLength + this.#order.byteLength + this.#residual.byteLength + this.#correction.byteLength;
	}


	/////////// Helpers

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
			if (!(best_value >= Matrix.pivot_tolerance) && !(small && best_value > Matrix.small_pivot * this.#terms(best, column))) return column;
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
