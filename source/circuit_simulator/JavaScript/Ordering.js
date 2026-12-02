/*
	circuit_simulator: the orderings of the sparse LU (Sparse.js), permutations that split a matrix into blocks and keep
	the factors of each block sparse.

	A pattern is the structure of a square matrix of size n in compressed columns: the rows of column j's entries are
	rows[starts[j]] up to rows[starts[j + 1] - 1], without repeats. An ordering looks only at where entries are, never
	at their values, so it belongs to the circuit's topology and is computed once per topology, as in KLU (T. A. Davis,
	E. Palamadai Natarajan, Algorithm 907: KLU, a direct sparse solver for circuit simulation problems, ACM Transactions
	on Mathematical Software 37(3), 2010):
	1. transversal: a maximum matching of rows to columns, so that the matched entries can form the diagonal.
	2. components: the strongly connected components of the matched matrix's graph, in the order Tarjan's algorithm
	completes them. They are the diagonal blocks of a block upper triangular form (BTF): each block is factored on its
	own, the blocks are solved from the last to the first, and entries outside the diagonal blocks never fill in.
	3. minimum_degree: inside each block, a symmetric permutation that keeps the block's LU factors sparse.
	All three are integer algorithms, so they give the same result in every JavaScript engine. An ordering changes how
	much work and memory the LU takes, never its solution beyond round-off.
*/
class Ordering {
	/////////////////////////// Static

	/////////// APIs

	/*
		A maximum matching of rows to columns, each match a structural entry (row, column). Returns { column_of_row,
		row_of_column, rank }, with -1 for an unmatched row or column. rank, the number of matches, is the structural
		rank: below n, the matrix is singular whatever its values, and an unmatched column is an unknown that the
		equations do not determine.
		Every diagonal entry that exists is matched first, so an MNA matrix keeps its own diagonal (a node's sum of
		conductances) wherever it can. The columns left, such as a voltage source's current, whose equation has no
		diagonal entry, are then matched along augmenting paths: the depth-first search of MC21, with its cheap assignment
		(I. S. Duff, On algorithms for obtaining a maximum transversal, ACM TOMS 7(3), 1981). Searching each unmatched
		column once gives a maximum matching from any first matching: a matching is maximum when no augmenting path is
		left (C. Berge, 1957), and a column with none still has none after other paths are augmented.
	*/
	static transversal(n, starts, rows) {
		const column_of_row = new Int32Array(n).fill(-1);
		const row_of_column = new Int32Array(n).fill(-1);
		let rank = 0;
		for (let column = 0; column < n; column++) {
			for (let p = starts[column]; p < starts[column + 1]; p++) {
				if (rows[p] !== column) continue;
				column_of_row[column] = column;
				row_of_column[column] = column;
				rank++;
				break;
			}
		}

		// One search at a time: the columns on the path, the row each one takes, and where each continues its scan.
		const cheap = new Int32Array(n);
		for (let column = 0; column < n; column++) cheap[column] = starts[column];
		const visited = new Int32Array(n).fill(-1);
		const path_columns = new Int32Array(n);
		const path_rows = new Int32Array(n);
		const resume = new Int32Array(n);
		for (let start = 0; start < n; start++) {
			if (row_of_column[start] >= 0) continue;
			let top = 0;
			let found = false;
			path_columns[0] = start;
			while (top >= 0) {
				const column = path_columns[top];
				const end = starts[column + 1];
				if (visited[column] !== start) {
					visited[column] = start;
					// Cheap assignment: an unmatched row of this column ends the path. Over the whole run each entry is tried once.
					let p = cheap[column];
					while (p < end && column_of_row[rows[p]] >= 0) p++;
					if (p < end) {
						cheap[column] = p + 1;
						path_rows[top] = rows[p];
						found = true;
						break;
					}
					cheap[column] = end;
					resume[top] = starts[column];
				}
				// Every row of this column is matched: go on through one whose column this search has not visited yet.
				let p = resume[top];
				while (p < end && visited[column_of_row[rows[p]]] === start) p++;
				if (p < end) {
					resume[top] = p + 1;
					path_rows[top] = rows[p];
					path_columns[++top] = column_of_row[rows[p]];
				}
				else top--;
			}
			if (!found) continue;
			for (let level = top; level >= 0; level--) {
				column_of_row[path_rows[level]] = path_columns[level];
				row_of_column[path_columns[level]] = path_rows[level];
			}
			rank++;
		}
		return { column_of_row: column_of_row, row_of_column: row_of_column, rank: rank };
	}

	/*
		The diagonal blocks of a block upper triangular form of a matrix whose rows all have a matched column
		(transversal with rank n). The graph has a node for each row r, standing for the entry (r, column_of_row[r]), and
		an edge from r to every other row of that column. Its strongly connected components are found by Tarjan's
		algorithm, without recursion (R. E. Tarjan, Depth-first search and linear graph algorithms, SIAM Journal on
		Computing 1(2), 1972), the method of I. S. Duff, J. K. Reid, An implementation of Tarjan's algorithm for the block
		triangularization of a matrix, ACM TOMS 4(2), 1978. Tarjan completes a component only after every component its
		edges reach, so the first one completed has entries only in its own rows: in completion order, every entry lies
		in or above the diagonal blocks.
		Returns { order, block_starts }: block b is the rows order[block_starts[b]] to order[block_starts[b + 1] - 1], in
		increasing order inside each block.
	*/
	static components(n, starts, rows, column_of_row) {
		const order = new Int32Array(n);
		const block_starts = [0];
		const index = new Int32Array(n).fill(-1);
		const low = new Int32Array(n);
		const on_stack = new Uint8Array(n);
		const stack = new Int32Array(n);
		const path = new Int32Array(n);
		const resume = new Int32Array(n);
		let counter = 0;
		let stack_top = 0;
		let filled = 0;
		for (let root = 0; root < n; root++) {
			if (index[root] >= 0) continue;
			let depth = 0;
			path[0] = root;
			index[root] = counter;
			low[root] = counter++;
			stack[stack_top++] = root;
			on_stack[root] = 1;
			resume[0] = starts[column_of_row[root]];
			while (depth >= 0) {
				const node = path[depth];
				const end = starts[column_of_row[node] + 1];
				let p = resume[depth];
				let descended = false;
				while (p < end) {
					const next = rows[p++];
					if (next === node) continue;
					if (index[next] < 0) {
						resume[depth] = p;
						index[next] = counter;
						low[next] = counter++;
						stack[stack_top++] = next;
						on_stack[next] = 1;
						path[++depth] = next;
						resume[depth] = starts[column_of_row[next]];
						descended = true;
						break;
					}
					if (on_stack[next] && index[next] < low[node]) low[node] = index[next];
				}
				if (descended) continue;
				if (low[node] === index[node]) {
					const begin = filled;
					let member = -1;
					while (member !== node) {
						member = stack[--stack_top];
						on_stack[member] = 0;
						order[filled++] = member;
					}
					order.subarray(begin, filled).sort();
					block_starts.push(filled);
				}
				depth--;
				if (depth >= 0 && low[node] < low[path[depth]]) low[path[depth]] = low[node];
			}
		}
		return { order: order, block_starts: Int32Array.from(block_starts) };
	}

	/*
		The approximate minimum degree ordering (AMD) of the pattern of C + C^T without its diagonal: P. R. Amestoy,
		T. A. Davis, I. S. Duff, An approximate minimum degree ordering algorithm, SIAM Journal on Matrix Analysis and
		Applications 17(4), 1996, and Algorithm 837: AMD, ACM TOMS 30(3), 2004. Eliminating a variable joins its
		neighbors into a clique, which is the fill-in of the LU factors; minimum degree eliminates first the variable with
		the fewest neighbors. Exact degrees cost too much to keep up to date, so, as in AMD:
		- the graph is a quotient graph: an eliminated variable becomes an element, the list of the variables of its
		  clique, so the graph never grows. An element whose variables all lie in a newer one is absorbed into it.
		- the degree of a variable i next to the new element p is AMD's upper bound, min(its degree before + |L_p \ i|,
		  |A_i \ i| + |L_p \ i| + the sum of |L_e \ L_p| over its other elements e), and at most the number of variables
		  left besides i. A_i: its neighboring variables. L_e: the variables of element e. |.| counts variables.
		- variables with the same neighbors (supervariables) are found by a hash and merged; a variable left with no
		  neighbor but the new element is eliminated together with it (mass elimination).
		- AMD's defaults: aggressive absorption, and dense rows, with more than max(16, 10 sqrt(n)) neighbors, left out of
		  the graph and ordered last (a power rail that reaches every part, for example).
		Returns order: order[k] is the variable eliminated k-th.
	*/
	static minimum_degree(n, starts, rows) {
		const order = new Int32Array(n);
		let placed = 0;
		if (n === 0) return order;

		const variable = 0;
		const element = 1;
		const gone = 2;
		const state = new Uint8Array(n);
		const weight = new Int32Array(n).fill(1);
		const degree = new Int32Array(n);
		// lists[i]: A_i for a variable, L_e for an element. elements[i]: the elements next to variable i, E_i.
		const lists = new Array(n);
		const elements = new Array(n);
		// The original variables a supervariable stands for, in the order they are eliminated.
		const members = new Array(n);
		for (let i = 0; i < n; i++) {
			lists[i] = [];
			elements[i] = [];
			members[i] = [i];
		}
		for (let column = 0; column < n; column++) {
			for (let p = starts[column]; p < starts[column + 1]; p++) {
				const row = rows[p];
				if (row === column) continue;
				lists[column].push(row);
				lists[row].push(column);
			}
		}
		const mark = new Int32Array(n).fill(-1);
		for (let i = 0; i < n; i++) {
			const list = lists[i];
			let kept = 0;
			for (const j of list) {
				if (mark[j] === i) continue;
				mark[j] = i;
				list[kept++] = j;
			}
			list.length = kept;
		}

		// Degree lists: head[d] starts a doubly linked list of the variables of degree d.
		const head = new Int32Array(n).fill(-1);
		const next = new Int32Array(n).fill(-1);
		const last = new Int32Array(n).fill(-1);
		const link = (i, d) => {
			degree[i] = d;
			last[i] = -1;
			next[i] = head[d];
			if (head[d] >= 0) last[head[d]] = i;
			head[d] = i;
		};
		const unlink = (i) => {
			if (next[i] >= 0) last[next[i]] = last[i];
			if (last[i] >= 0) next[last[i]] = next[i];
			else head[degree[i]] = next[i];
		};

		const dense_limit = Math.min(n, Math.max(16, 10 * Math.sqrt(n)));
		const dense = [];
		let eliminated = 0;
		for (let i = 0; i < n; i++) {
			const d = lists[i].length;
			if (d === 0) {
				// No neighbor: eliminated at once, with no fill.
				state[i] = gone;
				order[placed++] = i;
				eliminated++;
			}
			else if (d > dense_limit) {
				state[i] = gone;
				dense.push(i);
				eliminated++;
			}
			else link(i, d);
		}

		// Per step: mark[i] === step for i in L_p; seen[e] === step once |L_e \ L_p| is in external[e].
		mark.fill(-1);
		const seen = new Int32Array(n).fill(-1);
		const external = new Int32Array(n);
		const compared = new Int32Array(n).fill(-1);
		let compare_stamp = 0;
		let lowest = 0;
		for (let step = 0; eliminated < n; step++) {
			// The pivot: a variable of least degree, the one that reached its degree last.
			while (head[lowest] < 0) lowest++;
			const pivot = head[lowest];
			unlink(pivot);
			eliminated += weight[pivot];
			for (const original of members[pivot]) order[placed++] = original;

			// L_p: the variables of the pivot's elements and its own neighbors. Its elements are absorbed into it.
			mark[pivot] = step;
			const pattern = [];
			let size = 0;
			const gather = (i) => {
				if (state[i] !== variable || mark[i] === step) return;
				mark[i] = step;
				pattern.push(i);
				size += weight[i];
				unlink(i);
			};
			for (const e of elements[pivot]) {
				if (state[e] !== element) continue;
				for (const i of lists[e]) gather(i);
				state[e] = gone;
			}
			for (const i of lists[pivot]) gather(i);
			state[pivot] = element;
			elements[pivot] = [];

			// Scan 1: external[e] = |L_e \ L_p| for every other element e next to the pattern.
			for (const i of pattern) {
				for (const e of elements[i]) {
					if (state[e] !== element || e === pivot) continue;
					if (seen[e] !== step) {
						seen[e] = step;
						external[e] = degree[e];
					}
					external[e] -= weight[i];
				}
			}

			// Scan 2: the partial degree of each variable of the pattern, its new lists, and its hash.
			const buckets = new Map();
			for (const i of pattern) {
				let partial = 0;
				let hash = 0;
				const kept_elements = [pivot];
				for (const e of elements[i]) {
					if (state[e] !== element || e === pivot) continue;
					if (external[e] > 0) {
						partial += external[e];
						hash += e;
						kept_elements.push(e);
					}
					// Aggressive absorption: every variable of e is in L_p.
					else state[e] = gone;
				}
				const kept_variables = [];
				for (const j of lists[i]) {
					if (state[j] !== variable || mark[j] === step) continue;
					partial += weight[j];
					hash += j;
					kept_variables.push(j);
				}
				if (kept_elements.length === 1 && kept_variables.length === 0) {
					// Mass elimination: only the pivot's element is left next to i.
					state[i] = gone;
					size -= weight[i];
					eliminated += weight[i];
					for (const original of members[i]) order[placed++] = original;
					continue;
				}
				elements[i] = kept_elements;
				lists[i] = kept_variables;
				degree[i] = Math.min(degree[i], partial);
				const key = hash % n;
				if (!buckets.has(key)) buckets.set(key, []);
				buckets.get(key).push(i);
			}

			// Supervariables: variables of one hash bucket with the same elements and neighbors are merged.
			for (const bucket of buckets.values()) {
				for (let first = 0; first < bucket.length; first++) {
					const i = bucket[first];
					if (state[i] !== variable) continue;
					compare_stamp++;
					for (const e of elements[i]) compared[e] = compare_stamp;
					for (const j of lists[i]) compared[j] = compare_stamp;
					for (let second = first + 1; second < bucket.length; second++) {
						const j = bucket[second];
						if (state[j] !== variable || elements[j].length !== elements[i].length || lists[j].length !== lists[i].length) continue;
						let same = true;
						for (const e of elements[j]) if (compared[e] !== compare_stamp) same = false;
						for (const k of lists[j]) if (compared[k] !== compare_stamp) same = false;
						if (!same) continue;
						state[j] = gone;
						weight[i] += weight[j];
						for (const original of members[j]) members[i].push(original);
					}
				}
			}

			// The new element, and the final degrees of its variables: the partial degree plus |L_p \ i|.
			const left = n - eliminated;
			const kept = [];
			for (const i of pattern) {
				if (state[i] !== variable) continue;
				kept.push(i);
				const d = Math.min(degree[i] + size - weight[i], left - weight[i]);
				link(i, d);
				if (d < lowest) lowest = d;
			}
			lists[pivot] = kept;
			degree[pivot] = size;
		}
		for (const i of dense) order[placed++] = i;
		return order;
	}
}
