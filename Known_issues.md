# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

### circuit_simulator

- A gate that runs as switches makes the run crawl when its load pulls its own supply down. To see it, give a CMOS inverter its 5 V over 220 Ω, with A at ground and a red LED over 150 Ω at Y, and choose Switches under Runs as: only about 1 µs goes by in a second. The reason: how well its transistors conduct is taken at the supply of the time point before, so the two chase each other (Bridges.js, LogicOutput.refresh, and Switches.js). A way around it: 100 nF between its supply and ground, as every real board has them, or another choice under Runs as.

### ERD_generator

- `DROP INDEX` and `DROP FOREIGN KEY` do nothing with the names that MySQL gives by itself, and nothing says so. To see it, write ``CREATE TABLE `users` (`email` varchar(99) UNIQUE);`` and, below it, ``ALTER TABLE `users` DROP INDEX `email`;``: the mark uq stays. It is the same for a foreign key that MySQL calls `orders_ibfk_1`. The reason: only PostgreSQL's own names are known (index.html, default_key_name). A way around it: name the keys.
- MySQL's `FIRST` and `AFTER` do not count: a column that is added with `` ADD COLUMN `name` text AFTER `id` `` stands at the end. (index.html, parse_column_definition)
- Two statements of PostgreSQL are ignored and nothing says so: `SELECT * INTO copy FROM users`, which makes a table, and `ALTER INDEX one RENAME TO two`, after which `DROP INDEX two` does nothing. (index.html, parse_statement) A way around the first: `CREATE TABLE copy AS SELECT * FROM users`.
- In a table made with `LIKE`, the note on a column shows a default that is not there. To see it, write `CREATE TABLE users (state text DEFAULT 'new');` and `CREATE TABLE copy (LIKE users);` and point at state in copy. PostgreSQL takes defaults along only with `INCLUDING DEFAULTS`. (index.html, parse_table_element)

### hash_bench

- Chrome takes no file of about 2 GB or more, such as the image of an operating system, and the page says "This browser can't read a file this big." Safari takes it, but MD5 and CRC32 get slow beyond 2 GB: MD5 of 2.2 GB comes after 42 seconds, while all SHA hashes are there after 12. To see it, press File and choose a file of 2.2 GB. The reason: the file is read as a whole, because the browser's own SHA functions can't take it in parts (index.html, recompute and hash_bytes).

### SVG_resizer

- With "Rewrite coordinates to the new size", two rare kinds of drawings still come out wrong. In one, the style block has a rule for `svg` with something that counts once for each `<svg>`, such as `opacity`, and there is also a length in % or a rule for `g`. To see it, paste `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><style>svg { opacity: .5 }</style><rect width="50%" height="20" fill="red"/></svg>` and check the box: the red gets half as strong. The reason: such a drawing gets an `<svg>` of its own inside the new one, and the rule means both (index.html, create_wrapper). In the other, the `<svg>` itself has a `filter` or a `mask`: Safari's engine counts it in the units of the viewBox, which changes, and Chrome in pixels. A way around both: leave the box unchecked.

### Several tools

- In every tool with a bar at the top, its link `web_tools` is 65 by 19 px, smaller than a fingertip, which AGENTS.md rules out. (styles/core.css, .site_bar a) Measured in Chrome with emulated touch, at the size of an iPad.

## Not tested yet

- Every tool on a real iPad or iPhone, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- Every tool in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- Printer_Test with a real printer. Its USB connection was only imitated.
