# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- circuit_simulator: a 555, an op-amp or a motor driver without a supply can still give current, where something else on its supply rail leads to ground, as a pull-up resistor with a button does. The warning that it has no supply comes all the same. To see it, open the example 74-series chips on a breadboard and delete PS1: U1 gives 56 mA out of its supply pin. An LM741 that follows 1 V lifts such a rail to 1.8 V. The reason: the models of these chips hold only with a supply, so a chip without one is left out of the simulation, but that asks only for a path to ground at its supply pins, not for a source (Unwired.js, #lacking). A way around it: give the rail its supply.
- circuit_simulator: Make block can give the pins of the new block the wrong direction, so that they are on the wrong side: an output of a block or a gate inside it can become an input at the left, and an input an output at the right. The circuit runs the same. Of 493 pins of blocks that were made of two neighbours in the examples, 180 came out so. In a block that is made inside another one the supply and the ground come from ports, and these pins become inputs or outputs too, so nothing warns when a block of transistors that is made there has no supply. To see it, select X1 and X2 in the example Half adder of NAND gates and press Make block: PIN2, on which X1 has its output, is an input. The reason: power symbols, sources, grounds and the pins of transistors, op-amps and timers are asked which way a net goes, and ports and the pins of blocks and gates are not, so the side decides at which the net leaves the selection (Blocks.js, #describe_cut). A way around it: set the direction of the port in the new block.

### The most serious ones

They lose work, stop the page or give a wrong result, and most of them say nothing.

- infinite_canvas: with one board open in two tabs, a tab that is closed, or only hidden, saves the board as it knows it, over what the other tab has saved since. To see it, open the tool in two tabs, draw in the second one and close it, then close the first one too and open the tool again: the drawing is gone. The reason: leaving the page saves every time, even when nothing was changed in that tab (index.html, the listeners of pagehide and visibilitychange), and no tab hears of another one's saves. A way around it: have a board open in one tab only.
- circuit_simulator: with one circuit open in two tabs, scrolling the board is enough for a tab to save its old circuit over what was changed in the other. To see it, open the tool in two tabs, place a part in the second one and close it, then scroll the board of the first one and reload it: the part is gone. The reason: the view is saved together with the whole circuit, and the last save wins (App.js, #save, and Store.js). A way around it: have a circuit open in one tab only.
- ERD_generator: two tabs overwrite each other's SQL. To see it, open the tool in two tabs, type in the second one, then in the first one, and reload the second: what was typed there is gone. The reason: each tab saves all files with every change, and no tab hears of another one's saves (index.html, save_state). A way around it: use one tab.
- circuit_simulator: once a RAM chip inside a block and one of that block's ports are both deleted, the simulation no longer follows any edit, and an edit is saved only when the board is moved after it. Nothing says so. To see it, open the example Reference computer, zoom into MEMORY and delete RAM_LOW and then PORT1: the computer runs on as if both were still there. Choose MAR, wait a second, press Delete and reload the page: it is back. The console has "Cannot read properties of null (reading 'words')". The reason: the memory that the block's contents belong to has no shape any more, and its words are read without asking for that first (Memories.js, held); the error ends the edit before it is simulated and saved (App.js, changed). A way around it: Undo until both are back.
- circuit_simulator: Import a SPICE netlist… drops the first part of a circuit that has no title line, and does not say so. To see it, paste `V1 IN 0 5`, `R1 IN OUT 1k`, `R2 OUT 0 1k` and `.end`, each on a line of its own: it offers "V1_IN_0_5: 2 parts", without V1. The tool has the words for it ("The first line of a circuit is its title in SPICE…"), but they don't show. Nor does it say which line of a whole circuit it can't read: for a title, `V1 IN 0 5`, `R1 IN 0` and `.end` it says "There is no net IN in the circuit.", where a `.subckt` gives "Line 3: R1 needs two nodes and a value." The reason: what is wrong with the pins takes the place of what is wrong with the text (ImportView.js, #make_it). A way around it: write a title line first, or put the parts in a `.subckt`.
- infinite_canvas: when the browser has no room left, the tool stops saving the board and does not say so, and the menu of boards no longer opens. To see it, set a storage quota of 0.01 MB in Chrome's developer tools (Application, Storage), wait half a minute and draw: no message comes, and after a reload the drawing is gone. The reason: a write that finds no room ends with the abort of its transaction, which nothing listens to, so the save never ends (index.html, object_store). A way around it: Save writes the board to a file.
- JS_Scratchpad: Tab deletes the selected code instead of indenting it, and Ctrl+Z does not bring it back. To see it, select two lines and press Tab. Without a selection Tab empties the history of Ctrl+Z too, Shift+Tab also puts a tab in, and no key leads out of the editor. The reason: the key writes the whole text anew (index.html, the keydown listener of code_input). A way around it: put the cursor at the start of each line, and select nothing.
- JSON_beautifier: Tab deletes the selected text here too, and Load sample, Clear and a dropped file replace the whole text, without a way back. To see it, select some of the input, press Tab and then Ctrl+Z. The reason: each of them sets the value of input_area, which empties the browser's history (index.html). A way around it: keep a copy of the text elsewhere.
- text_bench: Undo takes back what was typed since the last button together with that button's change, and there is no redo. To see it, press UPPERCASE, type a sentence and press Undo: the sentence is gone too. The reason: only the buttons put the text on the undo stack, typing does not (index.html, set_text). A way around it: press Copy before Undo.
- JS_Scratchpad in Safari: an endless loop stops the whole page, and the code is lost with the tab, because it is not stored anywhere. To see it, run `while (true) {}`. The reason: Safari runs the frame with the code on the page's own thread, and there is no way to stop it. In Chrome the page stays usable. Seen in Safari's engine on Linux. A way around it: keep a copy of the code before it runs.
- JS_Scratchpad: many lines of `console.log` stop the page, for a time that grows with the square of their number. To see it, log 5,000 lines in a loop: it stands still for 12 s. Where scrollbars take up room, 2,000 lines take 16 s. The reason: each line asks for the height of the whole output to scroll to its end (index.html, append_entry). A way around it: log fewer, longer lines.
- JSON_beautifier: what JavaScript can't hold is changed, and it still says Valid: `12345678901234567890` becomes `12345678901234567000`, `1.0` becomes `1`, `1e400` becomes `null` and `-0` becomes `0`. Keys that are whole numbers move to the front, only the last of two equal keys stays, and Sort keys loses a key named `__proto__`. The reason: the output is made from the values that JSON.parse gives (index.html, render_output and sort_value). A way around it: none in the tool.
- hash_bench: a small file that is chosen while a big one is still being read gets the big one's hashes and size and keeps them, even when it is chosen once more. To see it, press File, choose a file of 100 MB and at once a small one. While a file is being read, the hashes and the verdict of the one before still show. The reason: the file whose reading ends last wins, not the one that was chosen last (index.html, load_file). A way around it: reload the page, then choose the small file.

### circuit_simulator

- In a window narrower than about 352 px, such as on the first iPhone SE or an iPhone with Display Zoom, the ⋯ button lies outside: at 320 px it goes from 310 to 346 px, and the page does not scroll there. So there is no New, Open, Save or Import. To see it, set a width of 320 px in the browser's developer tools. The reason: the top bar has no smaller form for it (index.html, .top_bar). A way around it: hold the phone sideways.
- The Undo in a message takes back whatever was done last, not what the message says. To see it, choose Clear the board in ⋯, place a part within the 6 seconds that the message stays and press its Undo: the part goes, and the board stays empty. It is the same after Delete this block, and after a memory or a program was replaced or cleared. The reason: the button calls Editor.undo, whatever came after (App.js, MemoryView.js and ProgramView.js). A way around it: press Undo in the top bar until all is back.
- The debugger goes on showing the size that a memory had when it was first listed. To see it, open the example Digits in an EEPROM, open Debugger at the bottom, choose X2, press Edit it under Behavior, write `M[64]` for `M[2048]` and leave the field: the debugger's list still says "X2, 2,048 words of 8 bits", with rows for words that are not there, and the Memory tab says 64. The reason: the table is made anew only for another memory, another first row or another number of memories (DebuggerView.js, #show_memory). A way around it: reload the page.
- Importing a big netlist stops the page, for a time that grows with the square of its length, and again with each letter that is typed in its text: 4,000 `.model` lines (127 kB) take 2 s and 8,000 take 8.5 s, and texts of up to 4,000,000 characters are allowed. The reason: each element is compared with all the elements before it, and each model makes a list of all models (Spice.js, #item and #last). A way around it: import only the part of the netlist that is needed.
- Import a SPICE netlist… refuses the form of PWL that PSpice's manual has, with brackets around each pair. To see it, paste `.subckt A IN GND`, `V1 IN GND PWL (0,0) (1m,5)` and `.ends`, each on a line of its own: "Line 2: V1's value: "(1m,5)" is not a number." The reason: only one pair of brackets is taken off (Spice.js, #source). A way around it: write `PWL(0 0 1m 5)`.
- The import's note on a pulse without a rise time has a number that is not rounded: "Here it is 9.999999999999999e-10 s." To see it, paste a title, `V1 1 0 PULSE(0 5 0 0 0 1u 2u)`, `R1 1 0 1k` and `.end`, each on a line of its own. (Spice.js, #pulse)
- A SPICE netlist leaves out a probe on a stepper's "Angle asked for" and does not say so in its notes. To see it, open the example Stepper motor and its sequence, choose Share and export… in ⋯ and then SPICE netlist: P1 is not there. (Netlist.js, #find_vectors)
- The interface says "Colour" and "Colours" in some places (the title of Voltages, a jumper's insulation, a picture for paper) and "Border color" in another.

### color_picker

- After a slider was moved back and forth for more than about four seconds, the address holds another color than the page, so a link that is copied then is wrong. To see it, move the hue back and forth for five seconds and open the address in another tab. In Safari, what is typed in the next ten seconds does not reach the address either. The reason: the address is written with every movement, and browsers allow only 200 (Chrome) or 100 (Safari) of that in ten seconds (index.html, render). A way around it: change the color once more a few seconds later.
- An address with a stray %, such as `#50%`, leaves every field empty until a color is typed. The reason: decodeURIComponent stands outside the try (index.html, load_from_hash).
- "Any CSS format" does not hold for `color()`: only srgb and display-p3 are read, and srgb-linear, a98-rgb, prophoto-rgb, rec2020, xyz, xyz-d50 and xyz-d65 are refused. To see it, type `color(rec2020 0.5 0.5 0.5)` in the hex field. (index.html, parse_color)
- A wrong number beside a slider is not marked, while a wrong text in the fields below is. To see it, type xyz beside Hue, and then in the hex field. The reason: the style for it is there for .format_input only (index.html).

### ERD_generator

- A dump with data (`pg_dump` without `--schema-only`) loses its keys if a name in the data has an apostrophe: "Unterminated string starts here." To see it, put `COPY public.users (name) FROM stdin;`, a line `O'Brien` and a line `\.` between a table and its `ALTER TABLE ... ADD CONSTRAINT`. The reason: the rows after COPY are read as SQL (index.html, tokenize). A way around it: make the dump with `--schema-only`.
- If the semicolon after a table is missing, the next table is left out and nothing says so. To see it, write `CREATE TABLE a (id int)` and, below it, `CREATE TABLE b (id int);`. The reason: what follows the columns is skipped up to the next semicolon (index.html, parse_create_table).
- Some statements are ignored and nothing says so: `DROP TABLE` (a table that is dropped and made again is "defined more than once"), `DROP INDEX`, `DROP CONSTRAINT` with the name that PostgreSQL gives by itself, such as `orders_user_id_fkey`, `ALTER TABLE ... SET SCHEMA`, `ALTER TYPE ... ADD VALUE`, `CREATE TABLE ... PARTITION OF` and `CREATE TABLE ... AS`. `SET search_path TO "$user", public` makes a schema named `$user`. (index.html, parse_statement, apply_alter_action and drop_constraint) A way around it: take these lines out, and write the tables as they are in the end.
- MySQL's `'it\'s'`, its comments that start with `#` and its `ALTER TABLE ... ADD KEY` are not understood: the first ends in "Unterminated string starts here.", without the tables after it, the second hides the table that follows it, and the third gives the table a column named key. (index.html, tokenize and apply_alter_action)
- Undo after Auto layout also takes back the SQL that was typed since. To see it, move a table, press Auto layout, type in the SQL and press Undo in the message. The same goes for the Undo after a file was removed. The reason: Undo brings back a copy of everything, not only of what the message says (index.html, take_snapshot).
- Of two files with the same name, such as users/schema.sql and orders/schema.sql, only the second stays, and nothing says so. To see it, drop both together. A way around it: rename one of them first.
- In a file with Windows line ends, a click on a problem marks a place that is too far on, by one character for each line above it. The reason: the browser drops the `\r` in its text field, and the places are counted with them (index.html, jump_to).
- Find a table says nothing when no table has that name. (index.html, find_and_focus)
- The message with Undo stays for good once the Tab key has gone to its Undo and on. The reason: the focus stops its clock, and nothing starts it again (index.html, toast_box).

### favicon_and_OGP

- A page URL with a stray %, such as `https://example.com/50%-off`, stops the previews and the checks: they keep showing what was there before, and nothing says so. The reason: decodeURIComponent throws an error (index.html, get_display_url). A way around it: write `%25` for the `%`.
- Corner radius gives half of what it says: at 50 % the corners are rounded by 25 % of the side, so an icon can't be a circle. The reason: the percentage is taken of half of the shorter side (index.html, render_icon and build_svg_favicon).
- The files for an "Installable web app" don't make a page installable in Chrome: the manifest lacks `start_url` and `display`. (index.html, build_manifest) A way around it: add `"start_url": "/"` and `"display": "standalone"` to site.webmanifest.
- Changing Folder, File name or "Keep the ICO as /favicon.ico" while Files & HTML is open jumps to Icons, where none of the three shows. (index.html, the listeners of setting_inputs)
- A title without spaces, such as a Chinese or a Japanese one, is cut to one line with "…" in the share image. The reason: lines break at spaces only (index.html, wrap_lines).
- Text that is dragged into a field is not taken. The reason: the page takes every drop for a file (index.html, the drop listener).

### hash_bench

- Under File, the text field of Text stays in place above the field for files. The reason: the `display: block` of textarea beats its `hidden` attribute (index.html).
- "Compare against a known checksum" says "No match" to right ones that are not plain hex: its own output as base64, a line of `sha256sum`, which has the file's name after the hash, and a hash with `sha256:` before it. (index.html, normalize_expected and update_verdict) A way around it: paste only the hash, in hex.

### hifz_tracker

- With two tabs, the brush that is chosen in one is also used by the other, whose buttons still show the old one, so a tap can clear a page instead of marking it. To see it, choose Clear in the second tab and tap on a marked page in the first. The reason: the settings are loaded with the progress, and the buttons are not drawn again (index.html, the storage listener). A way around it: choose the brush again in the tab that you use.
- A swipe that begins beside an open menu closes the menu and marks pages as well. To see it, open a juz's menu and swipe over some pages. The reason: only the click after it is held back, not the press (index.html, Popover).
- Progress that can't be read, such as after a damaged save, is overwritten with an empty one at once, and nothing says so, so it can't be rescued any more. To see it, change a letter in hifz_tracker's entry of the local storage and reload. The reason: the page saves the view it starts with (index.html, set_view). A way around it: a backup file.
- A backup file whose starting day is no date is accepted, and nothing says so. From then on each change and each load ends in "Invalid time value", and the Undo button stays grey. The reason: the import asks only whether the day is a text (index.html, import_backup). A way around it: Count from today.
- After a menu was used with the keyboard, the next Tab leaves the page instead of going on from the button that opened it. To see it, press Enter on a juz, then Escape and Tab. The reason: the menu is hidden while it has the focus, and the focus is not given back (index.html, Popover.close).

### infinite_canvas

- A size slider keeps the keyboard after it was used: once another element is selected, the arrow keys change that one's size instead of moving it, and Delete, Ctrl+Z and the letters of the tools do nothing. To see it, draw two strokes, select one, move Pen size, click the other one and press an arrow. The reason: a press on the board does not take the focus from the slider, and keys in a field are left to it (index.html, the keydown listener). A way around it: press a button of the sidebar first.
- Arrow keys carry an element out of its surface, and it disappears, because it still belongs to the surface and is cut off at its edge. To see it, draw a stroke inside a surface, select it and press Shift and an arrow until it is outside. The reason: only dragging asks for the surface below (index.html, nudge). A way around it: Undo, or drag it.
- A tap of the eraser on nothing, and a text that is opened and left as it was, empty Redo. The reason: begin_change does it before anything has changed (index.html).
- Colors written with `oklch()`, `lab()` or `color()`, typed or in a file, become other colors: `oklch(0.7 0.1 200)` becomes `#0100c8`. The reason: Chrome gives such a color back as it was written, and its numbers are taken for red, green and blue (index.html, parse_color, and Background.hex in Scripts/Backgrounds). A way around it: type hex, `rgb()` or `hsl()`.
- The picture tool offers SVG files and then says "Could not read a.svg.". The reason: createImageBitmap reads no SVG files (index.html, decode_image). A way around it: a PNG.
- With a text selected, Enter on a button of the sidebar opens the text instead of pressing the button, and Space never presses one. So the sidebar can't be used with the keyboard alone. (index.html, the keydown listener)
- A board whose name has no Latin letters is saved as canvas_2026-12-30.json. The reason: only a to z and 0 to 9 are kept (index.html, board_slug).
- A board file can name pictures by an address, and opening it fetches them, so whoever made the file can see that it was opened. AGENTS.md rules out requests to third parties. (index.html, import_assets)
- A quick double click on the board's name lists every board twice. The reason: the list is filled twice at the same time (index.html, open_board_menu).
- "Format copied." shows behind the window of Format for AI, where it can hardly be read.

### JS_Scratchpad

- `console.dir`, `trace`, `assert`, `group`, `count` and `time` show nothing, `table` shows what `log` would, and `%s`, `%d` and `%c` stay as they are. Objects are cut after 200 keys and nothing says so. (index.html, sandbox_source) A way around it: `console.log(JSON.stringify(value, null, 2))`.
- `console.log(new Date(NaN))` stops the script with "Invalid time value". The reason: toISOString is called for each date (index.html, sandbox_source, format).
- An error does not say in which line it is. (index.html, sandbox_source, window.onerror)
- `alert`, `prompt` and `confirm` do nothing and nothing says so. The reason: the frame has no allow-modals (index.html, run_code).
- Run pressed twice within some 20 ms can stay at "Running..." for good. To see it, hold Ctrl+Enter for a moment, some ten times. The reason: the first frame's late "ready" takes the code that the second one waits for (index.html, the message listener). A way around it: press Run again.
- The line between code and output can be moved with a mouse only, not with a finger or a pencil. Once it was moved, a window that is made narrower than 760 px keeps both side by side, with its lower half empty. (index.html, resizer) A way around it: copy the code and reload the page.
- Where scrollbars take up room, a line that is too long for the editor puts the colors and the line numbers 10 px out of line with the text at the very end of a long script. (index.html, code_input and its highlight)

### JSON_beautifier

- Many errors don't say where they are: in Chrome those that begin with "Unexpected token", such as the one for `[1, 2, }`, and in Safari all of them. The reason: the place is read from the browser's words, and these have none there (index.html, error_position). A way around it: with Chrome, look at the piece of text that the error quotes.
- The ^ under an error often stands in the wrong place: below the whole text if the line is longer than the window, as minified JSON is, and too far left if the line begins with tabs. To see it, paste one line of a thousand characters that lacks a comma. The reason: the ^ is moved there with spaces, which don't wrap and are narrower than tabs (index.html, error_report). A way around it: the line and the column above it are right.
- With Python dict on, a text that can't be repaired is said to be wrong near its start, wherever the fault is. Not repaired are `(1,)`, keys that are numbers, `True` or `None`, `'\xa0'`, `{1, 2}`, `1_000`, `0x1f`, `'one' 'two'`, `.5`, `5.`, `r'\d'`, texts in three quotes and comments with `#`. (index.html, repair_python_literal)
- A text with a byte order mark, as some Windows programs write it, is "Invalid JSON" when it is pasted. Text that is dragged into the input is not taken. (index.html, render_output and the drop listener)
- Below a folded block the line numbers are not those of the copied output. To see it, enter `{"a": {"x": 1, "y": 2, "z": 3}, "b": 4}` and fold "a": the number of "b" goes from 7 to 3. The reason: only the lines that show are counted (index.html, line_number).

### Printer_Test

- An answer that comes too late is shown as the answer to the next question, and after one question without an answer each later one runs out of time, even after Connect was pressed again. The reason: the read that ran out of time still waits at the printer's port and takes the next answer (index.html, receive), and connect does not close the port first. A way around it: reload the page. Tried with an imitated printer.
- In a browser without WebUSB, such as Safari, Connect says "undefined is not an object (evaluating 'navigator.usb.requestDevice')" and not that it needs Chrome or Edge. The other buttons show an error like it as long as nothing is connected.
- Clear log writes "Not connected. Choose Connect to pick a printer." even while a printer is connected. (index.html, the style of the empty log)

### SVG_resizer

- "Rewrite coordinates to the new size" gives a wrong picture for drawings with sizes in %, gradients in user space with %, dashes with `pathLength`, `animate`, or without `xmlns`, which a drawing copied out of a page often lacks. To see it, open a drawing with a rect whose width and height are 100% and halve its size. (index.html, bake_element, bake_gradient, bake_stroke and wrap_children) A way around it: leave the box unchecked.
- Sizes can't be typed as they are: 12.5 in Width becomes 512, and for a drawing of 24 px, 150 in Scale becomes 4.17. The reason: all fields are written anew with each key (index.html, sync_inputs). A way around it: paste the number.
- A size in mm, cm, in, pt, pc or em is read as pixels: 20mm becomes 20 px, where a browser shows 76. (index.html, parse_length)
- Download PNG does nothing and says nothing for a drawing with `foreignObject`, and leaves out pictures from other addresses though it says "Saved PNG". The reason: the browser does not give out a canvas with `foreignObject`, and that error is not caught (index.html, save_png).

### SVGs

- Add refuses a pasted drawing with `xlink:href` but without `xmlns:xlink`, or with `&nbsp;`, and says "This is not an SVG file, or it is broken.", though a page shows it. Only a missing `xmlns` is put in (index.html, clean).
- Pasting a text that is no SVG in Add does nothing and says nothing.

### text_bench

- camelCase, PascalCase, snake_case, kebab-case and CONSTANT_CASE drop every letter that is not a to z: "Привет мир" becomes nothing and "café crème" becomes "cafCrMe". Make a url slug does so too, but takes the accents away first. They also turn several lines into one name and "parseHTTPResponse" into "parse_httpresponse", and a slug has "don-t" for "don't". (index.html, to_words)
- Title Case writes "Don'T" for "don't" and "éCole" for "école", and leaves Cyrillic in lower case. The reason: `\b` in the pattern knows only the letters a to z (index.html).
- Leading spaces to tabs takes away an indent of 2 spaces and makes one tab of 6. It counts 4 spaces for a tab and drops the rest (index.html). A way around it: none, if the indent is not 4.
- Remove punctuation also takes the vowel signs of Arabic and Hindi, and Remove accents turns й into и and takes Korean letters apart. (index.html, strip_accents)
- Unescape html leaves `&#x27;`, `&nbsp;`, `&apos;` and `&hellip;` as they are. It knows only `&lt;`, `&gt;`, `&quot;`, `&#39;` and `&amp;` (index.html).
- An emoji counts as 2 characters or more, and Reverse text takes emoji with a skin tone and letters with accents apart. (index.html, update_stats)
- The bar at the top has a gap around it, and the heading sticks to it. The reason: the body's padding (index.html).

### Several tools

- circuit_simulator and infinite_canvas: an arrow key that is held down makes an undo step of each repeat, and 200 of them, about 7 seconds, push every earlier edit out of Undo. To see it, rotate a part, hold an arrow for ten seconds and press Undo until nothing is left: the part is still rotated. (Editor.js, #history_limit; infinite_canvas's index.html, nudge) A way around it: drag, or use short presses.
- circuit_simulator and infinite_canvas: the date in a file's name is Greenwich's and not your own: at 01:30 on 31 December in Tokyo, Save gives ..._2026-12-30.json. The reason: toISOString (App.js, save_file and #export_name; infinite_canvas's index.html, stamp).
- infinite_canvas, hifz_tracker and JSON_beautifier: with a Russian keyboard their shortcuts with letters do nothing: Ctrl+Z, Ctrl+S and the letters of the tools in the first, Ctrl+Z in the second and Ctrl+F in the third. The reason: they look at the letter that a key types and not at the key. circuit_simulator looks at both (Keys.js, of). A way around it: switch the keyboard to English. Tried with imitated keys.
- circuit_simulator, hash_bench, infinite_canvas, JSON_beautifier and SVG_resizer: a file that is dropped beside the field for it, such as on the top bar or a panel, is not taken, and the browser opens it in a new tab. The reason: only that field listens to the drop. A way around it: drop it on the board, or on the field.
- hash_bench and text_bench: Copy pressed twice within a second says "Copied" for good. The reason: the second press takes "Copied" for the button's own word (index.html, copy_value and flash).
- Seven tools have things to tap that are smaller than a fingertip, which AGENTS.md rules out: the names of the months in calendar (20 px high), the blocks' names in circuit_simulator's Levels (A is 7 by 21 px), the sliders in color_picker (22 px high), the × of a file in ERD_generator (20 by 27 px), the sliders and checkboxes in favicon_and_OGP (16 and 21 px high), the arrows that fold and Python dict in JSON_beautifier (17 by 23 px and 20 px high), and the checkbox in SVG_resizer (20 px high). Measured in Chrome with emulated touch, at the size of an iPad.
- circuit_simulator, color_picker, ERD_generator, favicon_and_OGP (its color fields), hash_bench, infinite_canvas, JS_Scratchpad, JSON_beautifier, SVG_resizer and text_bench: an iPhone zooms in on the page when a field is tapped, as iOS does with text below 16 px. The other tools have 16 px there. Only the sizes were measured, it was not tried on an iPhone. A way around it: pinch the page small again.
- color_picker, ERD_generator, hash_bench, JS_Scratchpad, JSON_beautifier, Printer_Test, SVG_resizer and text_bench have no meta description, which AGENTS.md asks of every tool.

## Not tested yet

- Every tool on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- Every tool in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- Printer_Test with a real printer. Its USB connection was only imitated.
