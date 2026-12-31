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
	mend it. In a short step of a run a large capacitor does the same to all that ties its two nodes to ground (Engine's #blur). So where lost is given, what rounding took from each number of the equations (Terms.js, Engine's #load), they are solved with
	twice the digits: each number of the factors and of the solution has beside it what a double leaves of it (take_away, settle, divide), as T. J. Dekker has it (A floating-point technique for extending the available precision, Numerische Mathematik
	18, 1971), with the sums of algorithm Dot2 (T. Ogita, S. M. Rump, S. Oishi, Accurate sum and dot product, SIAM Journal on Scientific Computing 26(6), 2005). To refine a solution by what is left of the equations, worked out with twice the digits (J.
	Demmel, Y. Hida, W. Kahan, X. S. Li, S. Mukherjee, E. J. Riedy, Error bounds from extra-precise iterative refinement, ACM Transactions on Mathematical Software 32(2), 2006), costs less, but goes by factors that are right in their first digits, and
	where such a tie is less than the last digit of what it stands beside, nothing of it is in them.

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
	static rounding_twice = 1e-30;

	// A number times this, and what is left of it, are the two halves of its digits (T. J. Dekker, A floating-point technique for extending the available precision, Numerische Mathematik 18, 1971).
	static #halves = 2 ** 27 + 1;


	/////////// APIs

	// Whether a pivot below PIVTOL is taken (see the header): its magnitude, and those of its terms together; small and faint as solve goes by them, and whether it was worked out with twice the digits.
	static takes(pivot, terms, small, faint, whole = false) {
		return (small || faint) && pivot > (whole ? this.rounding_twice : faint ? this.rounding : this.small_pivot) * terms;
	}

	/*
		Numbers with twice the digits, each in two arrays at one place: what a double holds of it in high, and what that leaves in low (see the header). JavaScript has no operation that multiplies and adds in one, so a product is taken apart by the halves
		of its digits.
	*/
	// Takes a times b from the number at a place. a_low and b_low: what a and b leave.
	static take_away(high, low, place, a, a_low, b, b_low) {
		const product = a * b;
		const a_scaled = this.#halves * a;
		const a_first = a_scaled - (a_scaled - a);
		const a_second = a - a_first;
		const b_scaled = this.#halves * b;
		const b_first = b_scaled - (b_scaled - b);
		const b_second = b - b_first;
		const of_product = a_second * b_second - (((product - a_first * b_first) - a_second * b_first) - a_first * b_second);
		const before = high[place];
		const difference = before - product;
		const taken = before - difference;
		const of_difference = (before - (difference + taken)) + (taken - product);
		low[place] += of_difference - of_product - (a * b_low + a_low * b);
		high[place] = difference;
	}

	// The number at a place as its nearest double and what that leaves, after take_away has worked on both.
	static settle(high, low, place) {
		const a = high[place];
		const b = low[place];
		const sum = a + b;
		const added = sum - a;
		low[place] = (a - (sum - added)) + (b - added);
		high[place] = sum;
	}

	// The number at a place, settled, divided by another one.
	static divide(high, low, place, by, by_low) {
		const first = high[place] / by;
		this.take_away(high, low, place, by, by_low, first, 0);
		low[place] = (high[place] + low[place]) / by;
		high[place] = first;
		this.settle(high, low, place);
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
	// Whether every pivot that is more than what rounding leaves is taken, at every solve; and what rounding took from each number of sums, where the solve has twice the digits, or null.
	faint = false;
	lost = null;

	#lu = null;
	#order = null;
	#residual = null;
	#correction = null;
	// With lost, what the numbers of #lu leave, and those of a solution, whose first halves are in #residual.
	#lu_low = null;
	#low = null;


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

	// As Sparse has them. This one is the reference, so what it holds an unknown by is looked at every time.
	mark() {}

	eased() {
		return true;
	}

	/*
		Solves A x = rhs into x. Returns null on success, or the index of the unknown whose pivot was too small
		(the equations have no unique solution there). A is left unchanged. small: take small pivots that are real (see
		the header). again: with the factors of the last solve, as Sparse does.
	*/
	solve(rhs, x, small = false, again = false) {
		this.held = false;
		if (!again || this.factors === 0) {
			const singular = this.#factor(small);
			if (singular !== null) return singular;
			this.factors++;
		}
		if (this.lost !== null) this.#substitute_whole(rhs, x);
		else {
			this.#substitute(rhs, x);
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
		for (const array of [this.sums, this.lost, this.#lu, this.#lu_low, this.#order, this.#residual, this.#correction, this.#low])
			if (array) bytes += array.byteLength;
		return bytes;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#lu, this.#order, this.#residual, this.#correction, this.#lu_low, this.#low];
	}

	set privates(values) {
		[this.#lu, this.#order, this.#residual, this.#correction, this.#lu_low, this.#low] = values;
	}


	/////////// Helpers

	// LU with partial pivoting into #lu, with lost what its numbers leave into #lu_low, and the row order into #order. Returns null, or the column whose pivot is too small.
	#factor(small) {
		const size = this.size;
		const lu = this.#lu;
		const whole = this.lost !== null;
		lu.set(this.values);
		if (whole) {
			if (this.#lu_low === null) this.#lu_low = new Float64Array(size * size);
			this.#lu_low.set(this.lost.subarray(0, this.right));
		}
		const low = this.#lu_low;
		for (let row = 0; row < size; row++) this.#order[row] = row;
		for (let column = 0; column < size; column++) {
			if (whole)
				for (let row = column; row < size; row++) Matrix.settle(lu, low, row * size + column);
			let best = column;
			let best_value = Math.abs(lu[column * size + column]);
			for (let row = column + 1; row < size; row++) {
				const value = Math.abs(lu[row * size + column]);
				if (value > best_value) {
					best = row;
					best_value = value;
				}
			}
			if (!(best_value >= Matrix.pivot_tolerance) && !Matrix.takes(best_value, this.#terms(best, column), small, this.faint, whole)) return column;
			if (best !== column) {
				for (const numbers of whole ? [lu, low] : [lu])
					for (let k = 0; k < size; k++) {
						const swap = numbers[column * size + k];
						numbers[column * size + k] = numbers[best * size + k];
						numbers[best * size + k] = swap;
					}
				const swap = this.#order[column];
				this.#order[column] = this.#order[best];
				this.#order[best] = swap;
			}
			const pivot = lu[column * size + column];
			if (whole) {
				for (let k = column + 1; k < size; k++) Matrix.settle(lu, low, column * size + k);
				for (let row = column + 1; row < size; row++) {
					const at = row * size + column;
					if (lu[at] === 0) continue;
					Matrix.divide(lu, low, at, pivot, low[column * size + column]);
					for (let k = column + 1; k < size; k++) Matrix.take_away(lu, low, row * size + k, lu[at], low[at], lu[column * size + k], low[column * size + k]);
				}
				continue;
			}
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

	// The same with twice the digits, by what the factors' numbers leave too, and what lost has of the right-hand side.
	#substitute_whole(rhs, x) {
		const size = this.size;
		const lu = this.#lu;
		const lu_low = this.#lu_low;
		if (this.#low === null) this.#low = new Float64Array(size);
		const [high, low] = [this.#residual, this.#low];
		for (let row = 0; row < size; row++) {
			high[row] = rhs[this.#order[row]];
			low[row] = this.lost[this.right + this.#order[row]];
			for (let k = 0; k < row; k++) Matrix.take_away(high, low, row, lu[row * size + k], lu_low[row * size + k], high[k], low[k]);
			Matrix.settle(high, low, row);
		}
		for (let row = size - 1; row >= 0; row--) {
			for (let k = row + 1; k < size; k++) Matrix.take_away(high, low, row, lu[row * size + k], lu_low[row * size + k], high[k], low[k]);
			Matrix.settle(high, low, row);
			Matrix.divide(high, low, row, lu[row * size + row], lu_low[row * size + row]);
			x[row] = high[row];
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
