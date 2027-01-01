/*
	circuit_simulator: a sparse real matrix and its LU factorization, the linear solver of the analog engine (level 1).
	The dense LU of Matrix.js stays as the reference it is tested against (Validation.js, group "Solver").

	Design: KLU, the LU written for circuit matrices (T. A. Davis, E. Palamadai Natarajan, Algorithm 907: KLU, a direct
	sparse solver for circuit simulation problems, ACM Transactions on Mathematical Software 37(3), 2010). A dense LU
	needs n^2 numbers and n^3 / 3 operations; a circuit matrix has a few entries per row, and this costs about what its
	factors hold.

	The pattern is every entry that a device may ever stamp, reserved in the device's setup before the first load
	(Devices.js), as SPICE allocates each device's matrix elements in its setup. Values change with every Newton
	iteration; the pattern never does, so what depends on it alone is done once per topology.
	analysis, once: the block triangular form (Ordering.transversal and Ordering.components), then the approximate
	minimum degree ordering (Ordering.minimum_degree) of each diagonal block of more than 3 rows. Smaller blocks keep
	their order, as in KLU.
	factor, with pivoting: left-looking LU of each diagonal block, column by column (J. R. Gilbert, T. Peierls, Sparse
	partial pivoting in time proportional to arithmetic operations, SIAM Journal on Scientific and Statistical Computing
	9(5), 1988). A depth-first search through the columns of L already computed finds every row the new column can
	reach, in topological order; a sparse triangular solve then computes the column. Threshold partial pivoting: the
	diagonal entry of the ordered block is the pivot when its magnitude is at least PIVREL times the largest candidate,
	otherwise the largest candidate is. PIVREL is 1e-3, ngspice's default, which ngspice-47 gives KLU as its pivot
	tolerance (src/maths/KLU/klusmp.c, SMPreorder), and KLU's own default. A pivot must also be at least
	Matrix.pivot_tolerance (PIVTOL, 1e-13) in magnitude, the dense LU's absolute tolerance; when no candidate is, the
	equations have no unique solution there, unless this one is real, and the caller allows small pivots or faint is set (Matrix.js).
	A pivot that is smaller than another candidate makes the numbers after it larger, up to 1,000 times, and their rounding errors too. Where they are candidates of a later column, the threshold stops that; where they are in U, nothing does. In a long
	loop of amplifiers whose equations are taken along the signal, it goes on from one to the next: around a ring of 51 with a gain of 5 each they grow 5^50 times, and the voltages have nothing to do with the circuit any more. (Whether it goes that way
	or against the signal, where the threshold sees it, hangs on how an ordering breaks its ties: KLU's own goes against it, and the one of Ordering.js along it.) So where a number of the factors outgrows the largest one of its column in the matrix by
	more than growth, in either way of factoring, all pivots are chosen once more, each the largest candidate of its column (roadmap step 9.9). KLU's measure of the same is the reciprocal pivot growth (klu_rgrowth in klu_diagnostics.c).
	refactor, every other iteration: the same pivots and the same patterns of L and U, with new values. Each reused pivot
	must still pass the same threshold test against the other candidates of its column; when one fails, the matrix is
	factored again with pivoting. A column of L and U is made from the same column of the matrix and from the earlier columns that it reaches, and from nothing else:
	where all of those are what they were, to the last bit, it is what it was too, and is left as it is (roadmap step 9.8). ngspice-47 factors again with pivoting only at the first iteration of an operating
	point (MODEINITJCT) and of a transient (MODEINITTRAN), and when a refactorization meets an exactly zero pivot
	(src/maths/ni/niiter.c). The threshold test asks more: it also catches a pivot that has become small without
	reaching zero, and it keeps pivots that are still good where those moments would discard them.
	solve: block back substitution, from the last block to the first: each block by its L and U, then the entries
	above it. One step of iterative refinement follows, as in Matrix.js (G. H. Golub, C. F. Van Loan, Matrix
	Computations, 4th edition, 2013, section 3.5.3): r = rhs - A x, then x += A^-1 r. With lost, no refinement, as the factors and the solution have twice the digits themselves (Matrix.js). A column stays then too where all that it is
	made from is what it was, with what rounding took from it.

	The contract is Matrix.js's: add adds a value to an entry, clear zeroes every value, and solve(rhs, x, small) returns null,
	or the unknown (column) where the equations have no unique solution. An unknown that the pattern alone leaves
	undetermined (structural rank below n) is reported without factoring. most, held, faint and lost: as in Matrix.js. The dense LU can name another unknown, since
	the two meet the singularity in different orders; both name an unknown that the equations do not determine.
	Rows are not scaled, so pivots are compared in the matrix's own units, as in the dense LU and in SPICE.
	The arithmetic is +, -, *, / and Math.abs, which the JavaScript standard rounds exactly, so a factorization gives the
	same result in every JavaScript engine, bit for bit.
*/
class Sparse {
	/////////////////////////// Static

	/////////// Variables

	// PIVREL: a pivot must be at least this fraction of the largest candidate of its column (see the header).
	static pivot_relative = 1e-3;

	// How far a number of the factors may outgrow the largest one of its column in the matrix (see the header). Rounding takes 1e-16 of a number with it, so with this about 1e-6 of a voltage, and the step of refinement leaves about the square of that.
	static growth = 1e10;

	// Blocks this small keep their order, as in KLU (klu_analyze.c: natural ordering for blocks of 3 rows or fewer).
	static #smallest_ordered_block = 4;


	/////////////////////////// Object

	/////////// Variables

	size = 0;
	// The numbers of the equations in one array: the matrix's values, by their slots, and from the place right on the right-hand side. values and rhs are those two stretches of it (Terms.js adds to both by one list).
	sums = null;
	right = 0;
	values = null;
	rhs = null;
	// Factorizations that chose their pivots, and those that reused the last pivots.
	factors = 0;
	refactors = 0;
	// As Matrix has them: how large an unknown may come out where it would be too large to be written, and whether the last solve held one there.
	most = Infinity;
	held = false;
	// As Matrix has them: whether every pivot that is more than what rounding leaves is taken, at every solve; and what rounding took from each number of sums, where the solve has twice the digits, or null.
	faint = false;
	lost = null;

	// The pattern in compressed columns: column j's entries are slots starts[j] to starts[j + 1] - 1, rows ascending. values shares the slots.
	#starts = null;
	#rows = null;
	// An unknown that the pattern leaves undetermined (structural rank below size), or -1.
	#undetermined = -1;
	// The ordered matrix: position k holds entry (#row_at[k], #column_at[k]) on its diagonal; block b is positions #block_starts[b] to #block_starts[b + 1] - 1.
	#row_at = null;
	#column_at = null;
	#position_of_row = null;
	#block_starts = null;
	// For each position, the slots of its column inside its block, and above it (rows of earlier blocks).
	#inside_starts = null;
	#inside_slots = null;
	#above_starts = null;
	#above_slots = null;
	// The factors. Position k: its pivot row and value; column k of U above the pivot (pivot rows of earlier positions, in topological order); column k of L below it (rows, already divided by the pivot).
	#factored = false;
	// Whether a number of the factors outgrew its column when their pivots were chosen last (choose).
	#grown = false;
	#pivot_rows = null;
	#pivot_values = null;
	#pivot_of_row = null;
	#u_starts = null;
	#u_rows = null;
	#u_values = null;
	#l_starts = null;
	#l_rows = null;
	#l_values = null;
	// What these numbers leave where they were worked out with twice the digits (#refactor_whole), or null while none ever were.
	#pivot_low = null;
	#u_low = null;
	#l_low = null;
	// The pivots when mark was last called, and after how many factorizations that was.
	#marked = null;
	#marked_at = -1;
	// The values that the factors are made from, by their slots, and with twice the digits what rounding took from them; which positions the last refactorization made anew; and how each was made: 0 as #refactor does it, 2 as #refactor_whole does, and 1
	// where the next one has to make it anyway, as it was left out or never made.
	#made_from = null;
	#lost_from = null;
	#renewed = null;
	#stale = null;
	// What solve works on (select): its positions, how many, where each block with any begins among them, and their columns. All of them are the same lists always, and part says whether they are not all.
	#all = null;
	#some = null;
	#active = null;
	#part = false;
	#block_of_position = null;
	// Work arrays, by row.
	#work = null;
	#side = null;
	#residual = null;
	#correction = null;
	#low = null;
	#visited = null;
	#path = null;
	#resume = null;
	#reached = null;


	/////////// APIs

	// size: the number of unknowns. entry_rows and entry_columns: the reserved entries, in pairs; repeats are allowed.
	constructor(size, entry_rows, entry_columns) {
		this.size = size;
		this.#store_pattern(entry_rows, entry_columns);
		this.right = this.#rows.length;
		this.sums = new Float64Array(this.right + size);
		this.values = this.sums.subarray(0, this.right);
		this.rhs = this.sums.subarray(this.right);
		this.#made_from = new Float64Array(this.right);
		this.#renewed = new Uint8Array(size);
		this.#stale = new Uint8Array(size);
		this.#work = new Float64Array(size);
		this.#side = new Float64Array(size);
		this.#residual = new Float64Array(size);
		this.#correction = new Float64Array(size);
		this.#visited = new Int32Array(size);
		this.#path = new Int32Array(size);
		this.#resume = new Int32Array(size);
		this.#reached = new Int32Array(size);
		this.#pivot_rows = new Int32Array(size);
		this.#pivot_values = new Float64Array(size);
		this.#pivot_of_row = new Int32Array(size);
		this.#u_starts = new Int32Array(size + 1);
		this.#l_starts = new Int32Array(size + 1);
		const in_order = new Int32Array(size);
		for (let position = 0; position < size; position++) in_order[position] = position;
		this.#all = { positions: in_order, columns: in_order, starts: Int32Array.of(0, size) };
		this.#active = this.#all;
		const capacity = this.#rows.length + size;
		this.#u_rows = new Int32Array(capacity);
		this.#u_values = new Float64Array(capacity);
		this.#l_rows = new Int32Array(capacity);
		this.#l_values = new Float64Array(capacity);
		this.#analyze();
	}

	clear() {
		this.sums.fill(0);
	}

	add(row, column, value) {
		this.values[this.slot(row, column)] += value;
	}

	get(row, column) {
		return this.values[this.slot(row, column)];
	}

	// The slot of an entry: a scan of short columns, a binary search of long ones. An entry that was not reserved is an error in a device.
	slot(row, column) {
		const rows = this.#rows;
		let low = this.#starts[column];
		let high = this.#starts[column + 1];
		if (high - low <= 8) {
			for (let slot = low; slot < high; slot++)
				if (rows[slot] === row) return slot;
		}
		else {
			while (low < high) {
				const middle = (low + high) >> 1;
				if (rows[middle] < row) low = middle + 1;
				else high = middle;
			}
			if (low < this.#starts[column + 1] && rows[low] === row) return low;
		}
		throw new Error("The matrix entry at row " + row + ", column " + column + " was stamped without being reserved: a device's setup must reserve every entry its load stamps.");
	}

	// out = A x
	multiply(x, out) {
		out.fill(0);
		for (let column = 0; column < this.size; column++) {
			const value = x[column];
			for (let slot = this.#starts[column]; slot < this.#starts[column + 1]; slot++) out[this.#rows[slot]] += this.values[slot] * value;
		}
		return out;
	}

	// left = rhs - A x, and sizes = |rhs| + |A| |x| (Matrix.js).
	remainder(rhs, x, left, sizes) {
		for (let row = 0; row < this.size; row++) {
			left[row] = rhs[row];
			sizes[row] = Math.abs(rhs[row]);
		}
		for (const column of this.#active.columns)
			for (let slot = this.#starts[column]; slot < this.#starts[column + 1]; slot++) {
				const term = this.values[slot] * x[column];
				left[this.#rows[slot]] -= term;
				sizes[this.#rows[slot]] += Math.abs(term);
			}
	}

	// Writes down the pivots of the last factorization, for eased.
	mark() {
		if (this.#marked === null) this.#marked = new Float64Array(this.size);
		this.#marked.set(this.#pivot_values);
		this.#marked_at = this.factors;
	}

	/*
		Whether something may hold an unknown by less than a part of what it did when mark was called: whether a pivot is smaller by that much, or other ones were chosen since. The pivot of the unknown that is found last among those that hold each other
		is what still holds them all: one over what A⁻¹ has there (Schur's complement).
	*/
	eased(part) {
		if (this.#marked_at !== this.factors) return true;
		const { positions } = this.#active;
		const [marked, pivots] = [this.#marked, this.#pivot_values];
		for (let index = 0; index < positions.length; index++)
			if (Math.abs(pivots[positions[index]]) < part * Math.abs(marked[positions[index]])) return true;
		return false;
	}

	// Which row's equation each unknown was found from in the last factorization: the column of each row's pivot (Resting.js).
	get pairs() {
		const column_of_row = new Int32Array(this.size);
		for (let position = 0; position < this.size; position++) column_of_row[this.#pivot_rows[position]] = this.#column_at[position];
		return column_of_row;
	}

	/*
		From now on solve finds only some of the unknowns, those with 1 in chosen, from the equations that their pivots are in, and leaves the others as they are (roadmap step 9.8, Resting.js). What those add to these equations is
		in the right-hand side then, and no entry of the chosen columns is in another equation. The factors are those of the whole matrix without the other rows and columns: the same pivots, and 0 where the pattern has more.
		null: all of them again. Returns the chosen ones, in the order of their pivots.
	*/
	select(chosen) {
		this.#part = chosen !== null;
		if (chosen === null) {
			this.#active = this.#all;
			return this.#all.columns;
		}
		if (this.#some === null) this.#some = { positions: new Int32Array(this.size), columns: new Int32Array(this.size), starts: new Int32Array(this.size + 1) };
		const { positions, columns, starts } = this.#some;
		let count = 0;
		let blocks = 0;
		let last = -1;
		for (let position = 0; position < this.size; position++) {
			const column = this.#column_at[position];
			if (chosen[column] === 0) {
				this.#stale[position] = 1;
				continue;
			}
			const block = this.#block_of_position[position];
			if (block !== last) starts[blocks++] = count;
			last = block;
			positions[count] = position;
			columns[count++] = column;
		}
		starts[blocks] = count;
		this.#active = { positions: positions.subarray(0, count), columns: columns.subarray(0, count), starts: starts.subarray(0, blocks + 1) };
		return this.#active.columns;
	}

	// The numbers of the columns that solve works on, and the right-hand sides of their equations, are 0 again: what clear does, where the others are not looked at.
	clear_selected() {
		const { sums, rhs } = this;
		const starts = this.#starts;
		const { positions, columns } = this.#active;
		for (let index = 0; index < columns.length; index++) {
			const end = starts[columns[index] + 1];
			for (let slot = starts[columns[index]]; slot < end; slot++) sums[slot] = 0;
			rhs[this.#pivot_rows[positions[index]]] = 0;
		}
	}

	/*
		Solves A x = rhs into x. Returns null on success, or the unknown whose equations have no unique solution.
		A is left unchanged. small: take small pivots that are real (Matrix.js). again: A is as it was at the last solve, or next to it, and that one's factors are used again (roadmap step 8.4: another right-hand side; Engine's #blur).
		Where only some unknowns are asked for (select), -1 says that a pivot does not serve them any more: other pivots need the whole matrix.
	*/
	solve(rhs, x, small = false, again = false) {
		this.held = false;
		if (this.#undetermined >= 0) return this.#undetermined;
		const whole = this.lost !== null;
		if (whole && this.#low === null) this.#widen();
		if (!this.#factored || (!again && !(whole ? this.#refactor_whole() : this.#refactor()))) {
			if (this.#part) return -1;
			const singular = this.#factor(small);
			if (singular !== null) return singular;
		}
		const { columns } = this.#active;
		if (whole) this.#substitute_whole(rhs, x);
		else {
			this.#substitute(rhs, x);
			// One step of iterative refinement: r = rhs - A x, then x += A^-1 r.
			const starts = this.#starts;
			const rows = this.#rows;
			const values = this.values;
			const residual = this.#residual;
			const correction = this.#correction;
			this.#take(rhs, residual);
			for (let index = 0; index < columns.length; index++) {
				const column = columns[index];
				const value = x[column];
				const end = starts[column + 1];
				for (let slot = starts[column]; slot < end; slot++) residual[rows[slot]] -= values[slot] * value;
			}
			this.#substitute(residual, correction);
			for (let index = 0; index < columns.length; index++) x[columns[index]] += correction[columns[index]];
		}
		for (let index = 0; index < columns.length; index++)
			if (!Number.isFinite(x[columns[index]])) return this.most === Infinity ? columns[index] : this.#hold(rhs, x);
		return null;
	}

	/*
		The pivots of the last factorization, which the next one tries first, and the counts (roadmap step 9.5): restore puts them back, so that solves in between leave no trace, not even in the last bit of a later one.
	*/
	keep() {
		const [above, below] = this.#factored ? [this.#u_starts[this.size], this.#l_starts[this.size]] : [0, 0];
		return { factored: this.#factored, factors: this.factors, refactors: this.refactors, pivot_rows: this.#pivot_rows.slice(), pivot_of_row: this.#pivot_of_row.slice(), u_starts: this.#u_starts.slice(), u_rows: this.#u_rows.slice(0, above), l_starts: this.#l_starts.slice(), l_rows: this.#l_rows.slice(0, below) };
	}

	restore({ factored, factors, refactors, pivot_rows, pivot_of_row, u_starts, u_rows, l_starts, l_rows }) {
		// The last pivots are still there where no other ones were chosen.
		if (this.factors !== factors || this.#factored !== factored) {
			this.#factored = factored;
			this.#pivot_rows.set(pivot_rows);
			this.#pivot_of_row.set(pivot_of_row);
			this.#u_starts.set(u_starts);
			this.#u_rows.set(u_rows);
			this.#l_starts.set(l_starts);
			this.#l_rows.set(l_rows);
			// The numbers beside them are not theirs.
			this.#stale.fill(1);
		}
		this.factors = factors;
		this.refactors = refactors;
	}

	// Its pattern in compressed columns, whose slots values shares: column j's entries are starts[j] to starts[j + 1] - 1, their rows in rows.
	get pattern() {
		return { starts: this.#starts, rows: this.#rows };
	}

	/*
		Counts for the statistics panel and Tests/bench.js, as ngspice's acct option reports them (cktacct.c): nonzeros,
		the entries of the matrix; factor_nonzeros, the entries of L and U and the entries above the diagonal blocks,
		which the solve uses; fill_ins, how many more that is; blocks and largest_block, of the block triangular form;
		factors and refactors. Before the first factorization, factor_nonzeros and fill_ins are null.
	*/
	get stats() {
		const blocks = this.#block_starts ? this.#block_starts.length - 1 : 0;
		let largest_block = 0;
		for (let block = 0; block < blocks; block++) largest_block = Math.max(largest_block, this.#block_starts[block + 1] - this.#block_starts[block]);
		const factor_nonzeros = this.#factored ? this.#u_starts[this.size] + this.#l_starts[this.size] + this.size + (this.#above_starts ? this.#above_starts[this.size] : 0) : null;
		return { nonzeros: this.#rows.length, factor_nonzeros: factor_nonzeros, fill_ins: factor_nonzeros === null ? null : factor_nonzeros - this.#rows.length, blocks: blocks, largest_block: largest_block, factors: this.factors, refactors: this.refactors };
	}

	// The memory the matrix and its factors hold, in bytes: every array, at its allocated size.
	get bytes() {
		let bytes = 0;
		const arrays = [this.sums, this.lost, this.#low, this.#starts, this.#rows, this.#row_at, this.#column_at, this.#position_of_row, this.#block_starts, this.#inside_starts, this.#inside_slots, this.#above_starts, this.#above_slots, this.#pivot_rows, this.#pivot_values, this.#pivot_of_row, this.#u_starts, this.#u_rows, this.#u_values, this.#l_starts, this.#l_rows, this.#l_values, this.#pivot_low, this.#u_low, this.#l_low, this.#marked, this.#made_from, this.#lost_from, this.#renewed, this.#stale, this.#work, this.#side, this.#residual, this.#correction, this.#visited, this.#path, this.#resume, this.#reached];
		for (const array of arrays)
			if (array) bytes += array.byteLength;
		return bytes;
	}

	// All that it keeps to itself, for the past of a run (Past.js): a new field has to be in both lists.
	get privates() {
		return [this.#starts, this.#rows, this.#undetermined, this.#row_at, this.#column_at, this.#position_of_row, this.#block_starts, this.#inside_starts, this.#inside_slots, this.#above_starts, this.#above_slots, this.#factored, this.#grown, this.#pivot_rows, this.#pivot_values, this.#pivot_of_row, this.#u_starts, this.#u_rows, this.#u_values, this.#l_starts, this.#l_rows, this.#l_values, this.#pivot_low, this.#u_low, this.#l_low, this.#marked, this.#marked_at, this.#made_from, this.#lost_from, this.#renewed, this.#stale, this.#all, this.#some, this.#active, this.#part, this.#block_of_position, this.#work, this.#side, this.#residual, this.#correction, this.#low, this.#visited, this.#path, this.#resume, this.#reached];
	}

	set privates(values) {
		[this.#starts, this.#rows, this.#undetermined, this.#row_at, this.#column_at, this.#position_of_row, this.#block_starts, this.#inside_starts, this.#inside_slots, this.#above_starts, this.#above_slots, this.#factored, this.#grown, this.#pivot_rows, this.#pivot_values, this.#pivot_of_row, this.#u_starts, this.#u_rows, this.#u_values, this.#l_starts, this.#l_rows, this.#l_values, this.#pivot_low, this.#u_low, this.#l_low, this.#marked, this.#marked_at, this.#made_from, this.#lost_from, this.#renewed, this.#stale, this.#all, this.#some, this.#active, this.#part, this.#block_of_position, this.#work, this.#side, this.#residual, this.#correction, this.#low, this.#visited, this.#path, this.#resume, this.#reached] = values;
	}


	/////////// Helpers

	// The compressed columns of the reserved entries, sorted, without repeats.
	#store_pattern(entry_rows, entry_columns) {
		const size = this.size;
		const counts = new Int32Array(size + 1);
		for (let index = 0; index < entry_columns.length; index++) {
			const row = entry_rows[index];
			const column = entry_columns[index];
			if (!(Number.isInteger(row) && Number.isInteger(column) && row >= 0 && column >= 0 && row < size && column < size)) throw new Error("A reserved matrix entry is outside the matrix: row " + row + ", column " + column + '.');
			counts[column + 1]++;
		}
		for (let column = 0; column < size; column++) counts[column + 1] += counts[column];
		const filled = counts.slice(0, size);
		const all_rows = new Int32Array(entry_columns.length);
		for (let index = 0; index < entry_columns.length; index++) all_rows[filled[entry_columns[index]]++] = entry_rows[index];
		const starts = new Int32Array(size + 1);
		let kept = 0;
		for (let column = 0; column < size; column++) {
			const piece = all_rows.subarray(counts[column], counts[column + 1]).sort();
			starts[column] = kept;
			for (let index = 0; index < piece.length; index++)
				if (index === 0 || piece[index] !== piece[index - 1]) all_rows[kept++] = piece[index];
		}
		starts[size] = kept;
		this.#starts = starts;
		this.#rows = all_rows.slice(0, kept);
	}

	// The block triangular form and the ordering of each block, then the slots each position's column needs.
	#analyze() {
		const size = this.size;
		const starts = this.#starts;
		const rows = this.#rows;
		const matching = Ordering.transversal(size, starts, rows);
		if (matching.rank < size) {
			this.#undetermined = matching.row_of_column.indexOf(-1);
			return;
		}
		const blocks = Ordering.components(size, starts, rows, matching.column_of_row);
		const order = blocks.order;
		const position_of_row = new Int32Array(size);
		for (let position = 0; position < size; position++) position_of_row[order[position]] = position;
		this.#row_at = new Int32Array(size);
		this.#column_at = new Int32Array(size);
		this.#block_starts = blocks.block_starts;
		for (let block = 0; block < this.#block_starts.length - 1; block++) {
			const first = this.#block_starts[block];
			const count = this.#block_starts[block + 1] - first;
			let local_order = null;
			if (count >= Sparse.#smallest_ordered_block) {
				// The block's own pattern, local index t for position first + t, ordered by AMD.
				const local_starts = new Int32Array(count + 1);
				const local_rows = [];
				for (let t = 0; t < count; t++) {
					const column = matching.column_of_row[order[first + t]];
					for (let slot = starts[column]; slot < starts[column + 1]; slot++) {
						const position = position_of_row[rows[slot]];
						if (position >= first && position < first + count) local_rows.push(position - first);
					}
					local_starts[t + 1] = local_rows.length;
				}
				local_order = Ordering.minimum_degree(count, local_starts, Int32Array.from(local_rows));
			}
			for (let t = 0; t < count; t++) {
				const row = order[first + (local_order ? local_order[t] : t)];
				this.#row_at[first + t] = row;
				this.#column_at[first + t] = matching.column_of_row[row];
			}
		}
		this.#position_of_row = new Int32Array(size);
		for (let position = 0; position < size; position++) this.#position_of_row[this.#row_at[position]] = position;

		const block_of_position = new Int32Array(size);
		for (let block = 0; block < this.#block_starts.length - 1; block++) block_of_position.fill(block, this.#block_starts[block], this.#block_starts[block + 1]);
		this.#block_of_position = block_of_position;
		this.#all.starts = this.#block_starts;
		const inside = [];
		const above = [];
		this.#inside_starts = new Int32Array(size + 1);
		this.#above_starts = new Int32Array(size + 1);
		for (let position = 0; position < size; position++) {
			const column = this.#column_at[position];
			const first = this.#block_starts[block_of_position[position]];
			for (let slot = starts[column]; slot < starts[column + 1]; slot++) {
				const row_position = this.#position_of_row[rows[slot]];
				if (row_position >= first) inside.push(slot);
				else above.push(slot);
			}
			this.#inside_starts[position + 1] = inside.length;
			this.#above_starts[position + 1] = above.length;
		}
		this.#inside_slots = Int32Array.from(inside);
		this.#above_slots = Int32Array.from(above);
	}

	// LU with pivoting: by PIVREL, and where the numbers grow too far by that, with the largest candidate of each column (see the header). Returns null, or the unknown whose column has no acceptable pivot.
	#factor(small) {
		let singular = this.#choose(small, Sparse.pivot_relative);
		if (this.#grown) singular = this.#choose(small, 1);
		if (singular === null) this.factors++;
		return singular;
	}

	/*
		LU with threshold partial pivoting of every diagonal block, a pivot being at least relative times the largest candidate of its column; with lost, with twice the digits. Returns null, or the unknown whose column has no acceptable pivot.
		grown: whether a number of the factors outgrew its column by too much on the way.
	*/
	#choose(small, relative) {
		const size = this.size;
		const rows = this.#rows;
		const values = this.values;
		const work = this.#work;
		const lost = this.lost;
		const low = this.#low;
		const reached = this.#reached;
		const pivot_of_row = this.#pivot_of_row;
		const tolerance = Matrix.pivot_tolerance;
		this.#factored = false;
		this.#grown = false;
		pivot_of_row.fill(-1);
		this.#visited.fill(-1);
		let u_count = 0;
		let l_count = 0;
		for (let position = 0; position < size; position++) {
			// The rows this column reaches through L, in topological order: reached[top] to reached[size - 1].
			let top = size;
			let most = 0;
			for (let entry = this.#inside_starts[position]; entry < this.#inside_starts[position + 1]; entry++) {
				const slot = this.#inside_slots[entry];
				work[rows[slot]] = values[slot];
				if (lost !== null) low[rows[slot]] = lost[slot];
				most = Math.max(most, Math.abs(values[slot]));
				if (this.#visited[rows[slot]] !== position) top = this.#reach(rows[slot], position, top);
			}
			// The sparse triangular solve, through the pivot rows in topological order.
			for (let index = top; index < size; index++) {
				const row = reached[index];
				if (lost !== null) Matrix.settle(work, low, row);
				const earlier = pivot_of_row[row];
				if (earlier < 0) continue;
				const value = work[row];
				if (lost === null)
					for (let entry = this.#l_starts[earlier]; entry < this.#l_starts[earlier + 1]; entry++) work[this.#l_rows[entry]] -= this.#l_values[entry] * value;
				else
					for (let entry = this.#l_starts[earlier]; entry < this.#l_starts[earlier + 1]; entry++) Matrix.take_away(work, low, this.#l_rows[entry], this.#l_values[entry], this.#l_low[entry], value, low[row]);
			}
			// The pivot: the diagonal when it is large enough, otherwise the largest candidate (the first one, if tied).
			const diagonal = this.#row_at[position];
			let largest = -1;
			let largest_row = -1;
			let diagonal_size = -1;
			for (let index = top; index < size; index++) {
				const row = reached[index];
				if (pivot_of_row[row] >= 0) continue;
				const magnitude = Math.abs(work[row]);
				if (magnitude > largest) {
					largest = magnitude;
					largest_row = row;
				}
				if (row === diagonal) diagonal_size = magnitude;
			}
			const pivot_row = diagonal_size >= tolerance && diagonal_size >= relative * largest ? diagonal : largest_row;
			if (pivot_row < 0 || (!(Math.abs(work[pivot_row]) >= tolerance) && !Matrix.takes(Math.abs(work[pivot_row]), this.#terms(pivot_row, position, top), small, this.faint, lost !== null))) {
				for (let index = top; index < size; index++) {
					work[reached[index]] = 0;
					if (lost !== null) low[reached[index]] = 0;
				}
				return this.#column_at[position];
			}
			const pivot = work[pivot_row];
			most *= Sparse.growth;
			if (Math.abs(pivot) > most) this.#grown = true;
			const needed = Math.max(u_count, l_count) + size - top;
			if (needed > this.#u_rows.length) this.#grow(needed);
			for (let index = top; index < size; index++) {
				const row = reached[index];
				if (pivot_of_row[row] < 0) continue;
				this.#u_rows[u_count] = row;
				if (lost !== null) this.#u_low[u_count] = low[row];
				this.#u_values[u_count++] = work[row];
				if (Math.abs(work[row]) > most) this.#grown = true;
				work[row] = 0;
			}
			this.#pivot_rows[position] = pivot_row;
			this.#pivot_values[position] = pivot;
			if (lost !== null) this.#pivot_low[position] = low[pivot_row];
			pivot_of_row[pivot_row] = position;
			work[pivot_row] = 0;
			for (let index = top; index < size; index++) {
				const row = reached[index];
				if (pivot_of_row[row] >= 0) continue;
				this.#l_rows[l_count] = row;
				if (lost === null) this.#l_values[l_count++] = work[row] / pivot;
				else {
					Matrix.divide(work, low, row, pivot, low[pivot_row]);
					this.#l_low[l_count] = low[row];
					this.#l_values[l_count++] = work[row];
				}
				work[row] = 0;
			}
			if (lost !== null)
				for (let index = top; index < size; index++) low[reached[index]] = 0;
			this.#u_starts[position + 1] = u_count;
			this.#l_starts[position + 1] = l_count;
		}
		this.#factored = true;
		this.#stale.fill(lost === null ? 0 : 1);
		this.#made_from.set(values);
		return null;
	}

	/*
		Depth-first search from a row through the columns of L, without recursion. A pivot row leads to the rows of its
		column of L; every other row ends the path. Rows are written to reached from top downward as they finish, so
		reached[top..] is in topological order. Returns the new top.
	*/
	#reach(start, position, top) {
		const path = this.#path;
		const resume = this.#resume;
		const visited = this.#visited;
		let depth = 0;
		path[0] = start;
		visited[start] = position;
		resume[0] = this.#pivot_of_row[start] < 0 ? -1 : this.#l_starts[this.#pivot_of_row[start]];
		while (depth >= 0) {
			const row = path[depth];
			const column = this.#pivot_of_row[row];
			let descended = false;
			if (column >= 0) {
				const end = this.#l_starts[column + 1];
				for (let entry = resume[depth]; entry < end; entry++) {
					const next = this.#l_rows[entry];
					if (visited[next] === position) continue;
					resume[depth] = entry + 1;
					visited[next] = position;
					path[++depth] = next;
					resume[depth] = this.#pivot_of_row[next] < 0 ? -1 : this.#l_starts[this.#pivot_of_row[next]];
					descended = true;
					break;
				}
			}
			if (descended) continue;
			this.#reached[--top] = row;
			depth--;
		}
		return top;
	}

	// The sum of the magnitudes of the terms that a candidate for a position's pivot is made of, while #factor works on its column.
	#terms(pivot_row, position, top) {
		let sum = 0;
		for (let entry = this.#inside_starts[position]; entry < this.#inside_starts[position + 1]; entry++) {
			const slot = this.#inside_slots[entry];
			if (this.#rows[slot] === pivot_row) sum += Math.abs(this.values[slot]);
		}
		for (let index = top; index < this.size; index++) {
			const row = this.#reached[index];
			const earlier = this.#pivot_of_row[row];
			if (earlier < 0) continue;
			for (let entry = this.#l_starts[earlier]; entry < this.#l_starts[earlier + 1]; entry++)
				if (this.#l_rows[entry] === pivot_row) sum += Math.abs(this.#l_values[entry] * this.#work[row]);
		}
		return sum;
	}

	/*
		New values with the pivots and patterns of the last factorization. Returns false, with the work array clean, when
		a reused pivot fails the threshold test (see the header); the caller then factors with pivoting.
	*/
	#refactor() {
		const { positions } = this.#active;
		const rows = this.#rows;
		const values = this.values;
		const made_from = this.#made_from;
		const renewed = this.#renewed;
		const work = this.#work;
		const inside_starts = this.#inside_starts;
		const inside_slots = this.#inside_slots;
		const u_starts = this.#u_starts;
		const u_rows = this.#u_rows;
		const u_values = this.#u_values;
		const l_starts = this.#l_starts;
		const l_rows = this.#l_rows;
		const l_values = this.#l_values;
		const pivot_of_row = this.#pivot_of_row;
		const pivot_rows = this.#pivot_rows;
		const pivot_values = this.#pivot_values;
		const tolerance = Matrix.pivot_tolerance;
		const relative = Sparse.pivot_relative;
		const growth = Sparse.growth;
		const stale = this.#stale;
		for (let index = 0; index < positions.length; index++) {
			const position = positions[index];
			const inside_first = inside_starts[position];
			const inside_end = inside_starts[position + 1];
			const u_first = u_starts[position];
			const u_end = u_starts[position + 1];
			let changed = stale[position] !== 0;
			for (let entry = inside_first; entry < inside_end; entry++) {
				const slot = inside_slots[entry];
				const value = values[slot];
				if (value === made_from[slot]) continue;
				made_from[slot] = value;
				changed = true;
			}
			for (let entry = u_first; entry < u_end && !changed; entry++)
				if (renewed[pivot_of_row[u_rows[entry]]] === 1) changed = true;
			if (!changed) {
				renewed[position] = 0;
				continue;
			}
			renewed[position] = 1;
			stale[position] = 0;
			let most = 0;
			for (let entry = inside_first; entry < inside_end; entry++) {
				const slot = inside_slots[entry];
				const value = values[slot];
				work[rows[slot]] = value;
				most = Math.max(most, Math.abs(value));
			}
			most *= growth;
			let grown = false;
			for (let entry = u_first; entry < u_end; entry++) {
				const row = u_rows[entry];
				const value = work[row];
				u_values[entry] = value;
				if (value === 0) continue;
				if (Math.abs(value) > most) grown = true;
				work[row] = 0;
				const earlier = pivot_of_row[row];
				const end = l_starts[earlier + 1];
				for (let below = l_starts[earlier]; below < end; below++) work[l_rows[below]] -= l_values[below] * value;
			}
			const pivot_row = pivot_rows[position];
			const pivot = work[pivot_row];
			work[pivot_row] = 0;
			const first = l_starts[position];
			const end = l_starts[position + 1];
			let largest = Math.abs(pivot);
			grown = grown || largest > most;
			for (let entry = first; entry < end; entry++) largest = Math.max(largest, Math.abs(work[l_rows[entry]]));
			if (grown || !(Math.abs(pivot) >= tolerance && Math.abs(pivot) >= relative * largest)) {
				for (let entry = first; entry < end; entry++) work[l_rows[entry]] = 0;
				this.#factored = false;
				return false;
			}
			pivot_values[position] = pivot;
			for (let entry = first; entry < end; entry++) {
				const row = l_rows[entry];
				l_values[entry] = work[row] / pivot;
				work[row] = 0;
			}
		}
		this.refactors++;
		return true;
	}

	/*
		#refactor with twice the digits. A pivot that is smaller than another candidate costs digits, of which there are more than enough for all that #choose would let pass: false only where one is smaller by more than growth, or nothing but what
		rounding leaves, and where a number outgrows its column (see the header).
	*/
	#refactor_whole() {
		const { positions } = this.#active;
		const { values, lost } = this;
		const [made_from, lost_from, renewed, stale] = [this.#made_from, this.#lost_from, this.#renewed, this.#stale];
		const [work, low] = [this.#work, this.#low];
		const [rows, inside_starts, inside_slots] = [this.#rows, this.#inside_starts, this.#inside_slots];
		const [u_starts, u_rows, u_values, u_low] = [this.#u_starts, this.#u_rows, this.#u_values, this.#u_low];
		const [l_starts, l_rows, l_values, l_low] = [this.#l_starts, this.#l_rows, this.#l_values, this.#l_low];
		const [pivot_of_row, pivot_rows] = [this.#pivot_of_row, this.#pivot_rows];
		for (let index = 0; index < positions.length; index++) {
			const position = positions[index];
			const inside_first = inside_starts[position];
			const inside_end = inside_starts[position + 1];
			const u_first = u_starts[position];
			const u_end = u_starts[position + 1];
			let changed = stale[position] !== 2;
			for (let entry = inside_first; entry < inside_end; entry++) {
				const slot = inside_slots[entry];
				if (values[slot] === made_from[slot] && lost[slot] === lost_from[slot]) continue;
				made_from[slot] = values[slot];
				lost_from[slot] = lost[slot];
				changed = true;
			}
			for (let entry = u_first; entry < u_end && !changed; entry++)
				if (renewed[pivot_of_row[u_rows[entry]]] === 1) changed = true;
			if (!changed) {
				renewed[position] = 0;
				continue;
			}
			renewed[position] = 1;
			stale[position] = 2;
			let scale = 0;
			for (let entry = inside_first; entry < inside_end; entry++) {
				const slot = inside_slots[entry];
				const row = rows[slot];
				work[row] = values[slot];
				low[row] = lost[slot];
				scale = Math.max(scale, Math.abs(values[slot]));
			}
			const most = Sparse.growth * scale;
			for (let entry = u_first; entry < u_end; entry++) {
				const row = u_rows[entry];
				Matrix.settle(work, low, row);
				const value = work[row];
				const value_low = low[row];
				u_values[entry] = value;
				u_low[entry] = value_low;
				work[row] = 0;
				low[row] = 0;
				if (value === 0) continue;
				scale = Math.max(scale, Math.abs(value));
				const earlier = pivot_of_row[row];
				const end = l_starts[earlier + 1];
				for (let below = l_starts[earlier]; below < end; below++) Matrix.take_away(work, low, l_rows[below], l_values[below], l_low[below], value, value_low);
			}
			const pivot_row = pivot_rows[position];
			Matrix.settle(work, low, pivot_row);
			const pivot = work[pivot_row];
			const pivot_low = low[pivot_row];
			work[pivot_row] = 0;
			low[pivot_row] = 0;
			const first = l_starts[position];
			const end = l_starts[position + 1];
			let largest = Math.abs(pivot);
			for (let entry = first; entry < end; entry++) {
				Matrix.settle(work, low, l_rows[entry]);
				largest = Math.max(largest, Math.abs(work[l_rows[entry]]));
			}
			scale = Math.max(scale, largest);
			const good = scale <= most && Math.abs(pivot) * Sparse.growth >= largest && Math.abs(pivot) > Matrix.rounding_twice * scale;
			for (let entry = first; entry < end; entry++) {
				const row = l_rows[entry];
				if (good) {
					Matrix.divide(work, low, row, pivot, pivot_low);
					l_values[entry] = work[row];
					l_low[entry] = low[row];
				}
				work[row] = 0;
				low[row] = 0;
			}
			if (!good) {
				this.#factored = false;
				return false;
			}
			this.#pivot_values[position] = pivot;
			this.#pivot_low[position] = pivot_low;
		}
		this.refactors++;
		return true;
	}

	// Solves once more, with every unknown held within ±most. Returns null, or an unknown that is no number even so, as where the right-hand side has none.
	#hold(rhs, x) {
		const { columns } = this.#active;
		this.held = true;
		this.#substitute(rhs, x, this.most);
		for (let index = 0; index < columns.length; index++)
			if (!Number.isFinite(x[columns[index]])) return columns[index];
		return null;
	}

	// x = A^-1 b with the factors: block by block from the last, forward with L, back with U, then the entries above the block. most: how large an unknown may come out.
	#substitute(b, x, most = Infinity) {
		const rows = this.#rows;
		const values = this.values;
		const work = this.#side;
		const { positions, starts } = this.#active;
		const pivot_rows = this.#pivot_rows;
		const pivot_values = this.#pivot_values;
		const column_at = this.#column_at;
		const l_starts = this.#l_starts;
		const l_rows = this.#l_rows;
		const l_values = this.#l_values;
		const u_starts = this.#u_starts;
		const u_rows = this.#u_rows;
		const u_values = this.#u_values;
		const above_starts = this.#above_starts;
		const above_slots = this.#above_slots;
		this.#take(b, work);
		for (let block = starts.length - 2; block >= 0; block--) {
			const first = starts[block];
			const end = starts[block + 1];
			for (let index = first; index < end; index++) {
				const position = positions[index];
				const value = work[pivot_rows[position]];
				const last = l_starts[position + 1];
				for (let entry = l_starts[position]; entry < last; entry++) work[l_rows[entry]] -= l_values[entry] * value;
			}
			for (let index = end - 1; index >= first; index--) {
				const position = positions[index];
				let value = work[pivot_rows[position]] / pivot_values[position];
				if (value > most) value = most;
				else if (value < -most) value = -most;
				x[column_at[position]] = value;
				const last = u_starts[position + 1];
				for (let entry = u_starts[position]; entry < last; entry++) work[u_rows[entry]] -= u_values[entry] * value;
			}
			for (let index = first; index < end; index++) {
				const position = positions[index];
				const value = x[column_at[position]];
				const last = above_starts[position + 1];
				for (let entry = above_starts[position]; entry < last; entry++) {
					const slot = above_slots[entry];
					work[rows[slot]] -= values[slot] * value;
				}
			}
		}
	}

	// The same with twice the digits, by what the factors' numbers leave too, and what lost has of the right-hand side.
	#substitute_whole(b, x) {
		const { positions, starts } = this.#active;
		const { values, lost, right } = this;
		const [high, low] = [this.#side, this.#low];
		const [rows, column_at, above_starts, above_slots] = [this.#rows, this.#column_at, this.#above_starts, this.#above_slots];
		const [pivot_rows, pivot_values, pivot_low] = [this.#pivot_rows, this.#pivot_values, this.#pivot_low];
		const [l_starts, l_rows, l_values, l_low] = [this.#l_starts, this.#l_rows, this.#l_values, this.#l_low];
		const [u_starts, u_rows, u_values, u_low] = [this.#u_starts, this.#u_rows, this.#u_values, this.#u_low];
		for (let index = 0; index < positions.length; index++) {
			const row = pivot_rows[positions[index]];
			high[row] = b[row];
			low[row] = lost[right + row];
		}
		for (let block = starts.length - 2; block >= 0; block--) {
			const first = starts[block];
			const end = starts[block + 1];
			for (let index = first; index < end; index++) {
				const position = positions[index];
				const row = pivot_rows[position];
				Matrix.settle(high, low, row);
				const value = high[row];
				if (value === 0) continue;
				const value_low = low[row];
				const last = l_starts[position + 1];
				for (let entry = l_starts[position]; entry < last; entry++) Matrix.take_away(high, low, l_rows[entry], l_values[entry], l_low[entry], value, value_low);
			}
			for (let index = end - 1; index >= first; index--) {
				const position = positions[index];
				const row = pivot_rows[position];
				Matrix.settle(high, low, row);
				Matrix.divide(high, low, row, pivot_values[position], pivot_low[position]);
				const value = high[row];
				const value_low = low[row];
				x[column_at[position]] = value;
				const last = u_starts[position + 1];
				for (let entry = u_starts[position]; entry < last; entry++) Matrix.take_away(high, low, u_rows[entry], u_values[entry], u_low[entry], value, value_low);
			}
			for (let index = first; index < end; index++) {
				const position = positions[index];
				const value = high[pivot_rows[position]];
				const value_low = low[pivot_rows[position]];
				const last = above_starts[position + 1];
				for (let entry = above_starts[position]; entry < last; entry++) {
					const slot = above_slots[entry];
					Matrix.take_away(high, low, rows[slot], values[slot], lost[slot], value, value_low);
				}
			}
		}
		low.fill(0);
	}

	// The numbers of a right-hand side in the equations that solve works on, into another array. What that has in the others is never read.
	#take(from, into) {
		if (!this.#part) {
			into.set(from);
			return;
		}
		const { positions } = this.#active;
		const pivot_rows = this.#pivot_rows;
		for (let index = 0; index < positions.length; index++) into[pivot_rows[positions[index]]] = from[pivot_rows[positions[index]]];
	}

	// Room for at least needed entries in each of L and U, doubling as they grow.
	#grow(needed) {
		const capacity = Math.max(needed, 2 * this.#u_rows.length);
		const u_rows = new Int32Array(capacity);
		const u_values = new Float64Array(capacity);
		const l_rows = new Int32Array(capacity);
		const l_values = new Float64Array(capacity);
		u_rows.set(this.#u_rows);
		u_values.set(this.#u_values);
		l_rows.set(this.#l_rows);
		l_values.set(this.#l_values);
		this.#u_rows = u_rows;
		this.#u_values = u_values;
		this.#l_rows = l_rows;
		this.#l_values = l_values;
		if (this.#low === null) return;
		const [u_low, l_low] = [this.#u_low, this.#l_low];
		this.#u_low = new Float64Array(capacity);
		this.#l_low = new Float64Array(capacity);
		this.#u_low.set(u_low);
		this.#l_low.set(l_low);
	}

	// Room for what each number of the factors leaves, for the first solve with twice the digits.
	#widen() {
		this.#low = new Float64Array(this.size);
		this.#lost_from = new Float64Array(this.right);
		this.#pivot_low = new Float64Array(this.size);
		this.#u_low = new Float64Array(this.#u_rows.length);
		this.#l_low = new Float64Array(this.#l_rows.length);
	}
}
