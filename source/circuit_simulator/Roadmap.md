# circuit_simulator roadmap

The plan for growing circuit_simulator from one LED into a tool where you can build a computer from transistors, on a schematic or on a breadboard, and trust every number it shows. What it is for, in short: [Mission.md](Mission.md).

We build it one step at a time, in order. Each step is small enough to finish, test and hand over on its own, and leaves the tool fully working.

## How to use this file

- **Order.** Steps run top to bottom. A step names what it needs when that is not simply the steps before it. Phases 8 and 9 can move earlier if the owner wants. The motors (steps 4.9 to 4.11) were added on 2026-12-26, during Phase 7, and built before 7.5, as the owner wanted, since everything they need was there. Phase 8 was built on 2026-12-27 beside steps 7.5 and 7.6, as the owner wanted, since it needs nothing of theirs. Of phase 9, steps 9.1, 9.2, 9.4, 9.5 and 9.7 were built on the same day. The owner declined 9.3 and put 9.6 off (see below).
- **Status** lives only in "At a glance": `[x]` done, with the date, and `[ ]` not done. The step marked **Next** is the one being worked on.
- **Changing the plan.** Edit this file in the same change. A dropped or declined step also goes into the protocol's DECISIONS, so nobody adds it back by accident.
- **The rules** are in /AGENTS.md and in the protocol block at the top of the script in index.html. This file plans the work; it never overrides them.

## What "best in class" means here

### Accuracy, the owner's first rule

- Every number, curve, glow and animation comes from the physics, or is labeled in the interface as an approximation, with what it leaves out.
- Every model has a source (a datasheet, a vendor SPICE model, a paper or a standard) and tests: closed forms, ngspice references and conservation checks. No step is done while a test fails.
- A faster model is a new, labeled level, tested against the level below it. Speed never comes from quietly dropping accuracy. A speed target that turns out to be out of reach is changed here, with the measurement, never met by cutting accuracy.

### UI and UX

- **Direct.** Place, wire, measure and adjust on the board itself. The boards get all the room that the panes around them leave, and everything else opens from what it belongs to, in one fixed pane (step 2.7).
- **Form follows function.** Every control and surface is there for a task and takes the shape of its content: the scope is wide because time runs across it, and a part's panel is a column of readings and values. Nothing is there for decoration.
- **Live.** The circuit always runs. An edit shows its effect at once, and drawing never waits for the engine.
- **Honest.** A part's model, level, valid range and source are one tap away. Errors name the parts involved, say why in plain words, and offer "Show".
- **Every input.** Apple Pencil, finger, mouse and keyboard, and each feature is specified for all four. Pencil hover where the browser reports it. Fingertip-sized targets. iPad portrait (about 820 px wide) and phones (about 390 px wide) work.
- **Forgiving.** Every change can be undone, everything autosaves, and old files always open.
- **Calm and part of web_tools.** The core.css tokens, one monochrome accent, red only for errors and destructive actions, Material Symbols Rounded filled icons, plain sentence-case text. Icons come with words: an icon that stands alone shows its name on hover and on long-press, and everywhere else a label sits beside it. Motion only where physics moves (current dots), and it can be turned off. The layout is the tool's own, not infinite_canvas's (step 2.7).

### DX, for people and AI agents working on the tool

- **No build step.** index.html runs as it is; Node runs the same engine files for tests.
- **One command each** for the tests, the benchmarks and the reference data.
- **Deterministic.** The same circuit and seed give the same result, bit for bit, in the same JavaScript engine. Engines may round Math.exp, Math.log and Math.pow differently in the last place (the JavaScript standard leaves them approximate), so between browsers nonlinear results can differ in their last digits; every tolerance stays far above that.
- **Text-first files.** Readable JSON with a published format (Format for AI), easy to diff in git.
- **Self-describing code.** Every file starts with a header saying what it holds, and the protocol's MAP lists every file.

## Done means

A step is done when all of these hold:

1. Its "Done when" list holds.
2. Every validation test passes, in the browser (Validate) and, from step 1.1 on, in Node (`node Tests/run.js`). New behavior has its own tests.
3. Manual tests pass with Pencil, finger, mouse and keyboard, at iPad portrait width and, from step 2.7 on, at phone width, after a reload, and through Save and Open.
4. No console errors. Files saved before the step still open.
5. The protocol block is updated (MAP, INVARIANTS, CHECKLISTS, REFERENCES, DECISIONS), and so is the Format for AI text once it exists (step 2.10).
6. A new capability comes with an example circuit that shows it.
7. The step is ticked in "At a glance", with the date.

## Where we started: milestone 1

- **Analog engine (SPICE class).** Modified nodal analysis; Newton-Raphson with SPICE's junction limiting; DC operating point with gmin and source stepping; transient with backward Euler and trapezoidal integration, truncation-error step control and exact breakpoints; dense LU with partial pivoting; SPICE's default tolerances, visible and changeable.
- **Parts.** Ground, resistor (with its power rating), capacitor, inductor, DC, pulse and sine voltage sources, DC current source, toggle switch, push button, 1N4148 diode (Nexperia's model), red LED (Würth 151053RS03000, glowing at its 623 nm wavelength).
- **Board.** An endless canvas in the infinite_canvas layout. Place, move, rotate and delete parts; wires with T junctions; undo and redo; probes and a scope; current dots where the current is determined; live readings; errors and warnings for circuits without a unique solution; rating checks.
- **Validation.** 17 tests (closed forms, ngspice-47 references, conservation checks), run from Validate in the browser.
- **Files.** Save and open as .json; autosave in the browser.

## At a glance

Phase 1 · Foundation

- [x] 1.1 Tests and benchmarks without a browser · 2026-12-02
- [x] 1.2 Projects: many circuits, versioned files · 2026-12-02
- [x] 1.3 The engine in a background worker · 2026-12-02
- [x] 1.4 A sparse solver for large circuits · 2026-12-02

Phase 2 · Editing that keeps up with you

- [x] 2.1 Part library and quick add · 2026-12-02
- [x] 2.2 Wires that route themselves · 2026-12-02
- [x] 2.3 Copy, paste and flip · 2026-12-07
- [x] 2.4 Net names, power symbols and notes · 2026-12-07
- [x] 2.5 Values as engineers write them · 2026-12-10
- [x] 2.6 Adjust and measure while it runs · 2026-12-11
- [x] 2.7 The board fills the window · 2026-12-13, in panes since 2026-12-28
- [x] 2.8 The hardware picker · 2026-12-13
- [x] 2.9 Readings first in the panel · 2026-12-17
- [x] 2.10 Format for AI · 2026-12-17

Phase 3 · Measuring like a lab bench

- [x] 3.1 Scope 2.0 · 2026-12-17
- [x] 3.2 Bench instruments · 2026-12-20
- [x] 3.3 DC sweep and curve tracer · 2026-12-22
- [x] 3.4 Temperature · 2026-12-22

Phase 4 · Real parts and transistors

- [x] 4.1 Vendor models and model cards · 2026-12-22
- [x] 4.2 Controlled and behavioral sources, op-amps · 2026-12-22
- [x] 4.3 Bipolar transistors · 2026-12-22
- [x] 4.4 MOSFETs · 2026-12-22
- [x] 4.5 More diodes and LEDs · 2026-12-22
- [x] 4.6 Real switches and relays · 2026-12-22
- [x] 4.7 Batteries and regulators · 2026-12-22
- [x] 4.8 The 555 timer · 2026-12-22
- [x] 4.9 DC motors · 2026-12-26
- [x] 4.10 Motor drivers · 2026-12-26
- [x] 4.11 Stepper motors · 2026-12-26

Phase 5 · The breadboard

- [x] 5.1 Breadboard view · 2026-12-22
- [x] 5.2 Parts that look like the real ones · 2026-12-22
- [x] 5.3 Mistakes behave like the real thing · 2026-12-22
- [x] 5.4 Breadboard parasitics · 2026-12-22

Phase 6 · From transistors to logic

- [x] 6.1 Blocks (hierarchy) · 2026-12-23
- [x] 6.2 Logic gates from transistors · 2026-12-23
- [x] 6.3 Gate-level engine · 2026-12-23
- [x] 6.4 Timing from transistors (characterization) · 2026-12-23
- [x] 6.5 Analog meets digital · 2026-12-23
- [x] 6.6 Switch-level engine · 2026-12-23
- [x] 6.7 A level per block, proven · 2026-12-23
- [x] 6.8 Logic analyzer and test benches · 2026-12-23
- [x] 6.9 74-series chips · 2026-12-23

Phase 7 · A computer

- [x] 7.1 Arithmetic and memory blocks · 2026-12-23
- [x] 7.2 Clock and run control · 2026-12-23
- [x] 7.3 Memory contents, microcode and an assembler · 2026-12-24
- [x] 7.4 The reference computer · 2026-12-24
- [x] 7.5 Debugger · 2026-12-27
- [x] 7.6 All the way down to transistors · 2026-12-27
- [x] 7.7 Going back in time · 2026-12-30
- [x] 7.8 The highest clock speed · 2026-12-31

Phase 8 · Analog in depth

- [x] 8.1 AC analysis and Bode plots · 2026-12-27
- [x] 8.2 Sweeps, tolerances and Monte Carlo · 2026-12-27
- [x] 8.3 Fourier analysis · 2026-12-27
- [x] 8.4 Noise analysis · 2026-12-27
- [x] 8.5 Coupled inductors, transformers and crystals · 2026-12-27
- [x] 8.6 Transmission lines · 2026-12-27
- [x] 8.7 Gear integration · 2026-12-27

Phase 9 · Share, teach and scale

- [x] 9.1 SPICE netlists in and out · 2026-12-27
- [x] 9.2 Scripting · 2026-12-27
- [ ] 9.3 ngspice in the browser (optional) · declined by the owner, 2026-12-27
- [x] 9.4 Share, embed and export · 2026-12-27
- [x] 9.5 Explain mode and guided labs · 2026-12-27
- [ ] 9.6 Uzbek and Russian · put off by the owner, 2026-12-27
- [x] 9.7 Accessibility · 2026-12-27
- [x] 9.8 Performance at scale · 2026-12-28
- [x] 9.9 Transistors inside a chip · 2026-12-28

## Decisions the owner makes along the way

- **2.6** Voltage colours on wires: whether a two-sided scale (negative and positive) may add colours beyond the core.css tokens. Decided 2026-12-11: yes, green above 0 V and red below, as two new core.css tokens (voltage_positive, voltage_negative), with ink_faint at 0 V.
- **2.7** The layout. Decided 2026-12-11: a canvas-first layout for circuit_simulator only, as each tool may have its own. The board fills the window; surfaces open in fixed places, are never dragged and do not dock for now; the site bar goes; phones are supported. Changed 2026-12-28: the page is split into panes, which keep the look of floating surfaces: a header; left, main and right; and a footer as wide as the page, where the scope, the debugger and the other tools of the circuit open. Its height was not to be dragged at first. Later that day: it is, at the footer's top edge; buttons as on macOS, ✕ − +, hide, minimize and maximize the footer; and zoom, Fit, Voltages and Current are in its row, at the right. Changed 2026-12-31: ✕ minimizes the footer to its row, − and + are gone, and the edge that drags its height is always there.
- **3.1** Whether the scope, and the instruments after it, may dock (push the board aside) instead of floating over it. Decided 2026-12-17: no, the scope keeps floating in the bottom place of step 2.7, with its normal and tall heights. Changed 2026-12-28: it opens in the footer (2.7), which takes its room from the boards.
- **4.4** MOSFET gate capacitance: a charge-conserving model, or ngspice's Meyer model labeled as such. Decided 2026-12-22: charge-conserving (Ward and Dutton), its difference from ngspice stated in the tests.
- **5.2** Physical colours on the breadboard (resistor bands, wire insulation): an exception to "no new interface colours". Decided 2026-12-22: yes, on physical objects only (bands, wire insulation, boards and part bodies); buttons, panels and text keep the interface's colours, and AGENTS.md records it.
- **6.9** Which logic family comes first: 74LS (the reference computer's) or 74HC and 74HCT. Built 2026-12-23 with 74LS first, the option named first here; 74HC and 74HCT followed on 2026-12-28.
- **9.3** Whether an ngspice WebAssembly build fits the repo rules (size and licences). Decided 2026-12-27: no ngspice in the browser. The tool itself should become people's first choice, and not a way to ngspice. The SPICE export and import of step 9.1 stay available.
- **9.6** When to add Uzbek and Russian. Decided 2026-12-27: not now. The tool is in English only, at the moment and for a while, so no text is prepared for translation.

## Phase 1 · Foundation

Invisible on its own, but every later step is faster and safer because of it.

### 1.1 Tests and benchmarks without a browser

**Why.** The 17 tests run only in the browser. The Node harness used to build milestone 1 lives outside the repo. Every later step needs a one-command check that anyone can run.

**Build**

- `Tests/run.js`: plain Node, no packages. It loads the engine files and Reference.js the way the page does, runs every validation test, prints each result with its error and its limit, and exits with an error code if any test fails.
- `Tests/bench.js`: times fixed circuits for the DC point and a fixed stretch of transient: the LED example, the rectifier, and RC ladders of 100 and 1,000 sections (10,000 once 1.4 is done). It prints a table for comparing before and after a change.
- Protocol: Tests/ in the MAP; running Tests/run.js added to the manual tests.

**Done when**

- `node Tests/run.js` passes 17 of 17, in seconds, with the browser's verdicts and limits. Its values match the browser's bit for bit for linear circuits. With diodes, the values of voltages and currents agree to nine or more significant digits, while the conservation ratios, which measure round-off itself, differ more and stay far below their limit (see "Deterministic" above).
- `node Tests/bench.js` prints a stable table; its first numbers are recorded in DECISIONS as the baseline.

### 1.2 Projects: many circuits, versioned files

**Why.** Today one circuit lives in localStorage. Real work needs many circuits, and blocks (6.1) need a project to live in.

**Build**

- Circuits stored in IndexedDB, the way infinite_canvas stores boards; localStorage keeps only small settings. A circuit list: new, rename, duplicate, delete, switch. Autosave on every change. The milestone 1 autosave moves into the list on first start.
- File format version 1: a `version` field, every field's unit and default written in Circuit.js's header, and a chain of migrations so every older file opens.
- Open a .json by dropping it on the board; Save and Open stay.
- Examples open as copies, so an example is never changed by accident.

**Done when**

- Circuits survive reloads and switching. A milestone 1 file and the milestone 1 autosave open unchanged (tests).
- Every example opens and simulates in `Tests/run.js`.
- Storage errors (a full disk, private browsing) are shown, never swallowed.

### 1.3 The engine in a background worker

**Why.** Large circuits must never freeze drawing or input. The engine files already avoid the DOM, so they can move.

**Build**

- A Web Worker runs the engine. The page sends the compiled netlist, switch events and run settings; the worker sends back readings, accepted scope points and errors.
- The board draws the latest readings at the display's frame rate. Circuit time stays separate from wall-clock time.
- Engine statistics in the settings panel: Newton iterations, accepted and rejected steps, the smallest step, the matrix size and the time per step (what SPICE's `acct` option reports).
- When a worker cannot start (for example, a page opened from disk), the engine runs on the main thread and the interface says so.

**Done when**

- Every test gives identical results, bit for bit, in the worker and on the main thread.
- While a slow benchmark circuit runs, panning, zooming and editing stay smooth.

### 1.4 A sparse solver for large circuits

**Why.** Dense LU's memory grows with the square of the node count and its time with the cube. Transistor-level logic means thousands of nodes.

**Build**

- A sparse LU in the style of KLU, the solver written for circuit matrices: block triangular form, a fill-reducing ordering (AMD), and left-looking LU with threshold partial pivoting. The symbolic work is done once per topology; each Newton iteration only refactors the numbers.
- The same contract as Matrix.js today: the same pivot tolerance, singular matrices reported by unknown, iterative refinement kept where it helps.
- Dense LU stays as the reference that the sparse solver is tested against.

**Done when**

- Every test matches the dense results to round-off.
- The 10,000-section RC ladder solves. Time and memory are recorded against the 1.1 baseline.

## Phase 2 · Editing that keeps up with you

### 2.1 Part library and quick add

**Why.** A palette works for 12 parts. With hundreds (Phase 4 on), finding and placing a part must stay fast.

**Build**

- A library in the sidebar: categories (sources, passives, diodes, transistors, switches, instruments, logic, chips), search with search words ("cap" finds capacitors, "1n4148" the diode), and recent parts.
- Quick add from the keyboard: press `/`, type `r 4.7k` or `led red`, and Enter places it at the pointer, ready to place again. The same box finds a part on the board by name (`R12`) and jumps to it. The RKM form, `r 4k7`, comes with step 2.5 (the owner's choice).
- With Pencil or finger: tap a part in the library, then tap the board; it stays armed until Escape or another tool.
- Replace a placed part with another that has the same pins, keeping its wires.
- A shortcut sheet (press `?`).
- Every part carries a name, a category, search words, a one-line description and its model's source.

**Done when**

- Every part can be found by its name, its value or a search word (tests).
- Placing works by keyboard alone, by Pencil alone and by finger alone.

### 2.2 Wires that route themselves

**Why.** Wiring is most of the work in a schematic.

**Build**

- Drawing from a terminal or a wire makes an orthogonal path with an automatic bend, which flips side as the pointer moves. A tap adds a corner; tapping a terminal or a wire ends the wire.
- Moving parts keeps their wires attached and orthogonal; only the segments next to a moved part change.
- Dragging a wire segment moves it sideways. Collinear segments merge; zero-length pieces disappear.
- Touching a wire highlights its whole net, every wire and pin on it, with the net's name and voltage.
- The connection rules stay explicit: wire ends and T junctions connect and show a dot; crossings never connect.

**Done when**

- Compile tests for tricky geometry (crossings, overlaps, collinear joins, a T junction in the middle of a segment) show no accidental connections and no lost ones.
- Manual tests with all four inputs.

### 2.3 Copy, paste and flip

**Build**

- Copy, cut, paste and duplicate with Ctrl + C, X, V and D, plus Copy and Paste buttons in the sidebar footer for iPad, as in infinite_canvas. Paste works across circuits and tabs through the system clipboard, falling back to an in-page copy.
- A paste lands one step from the original when that spot is in view, otherwise under the pointer or in the middle of the view, as in infinite_canvas.
- Copies get fresh names (a copied R1 becomes the next free R number). Wires between copied parts come along.
- Flip parts and selections. A selection rotates and flips as a group and stays on the grid.
- Rotating and flipping keep wires attached, as moving does since 2.2 (Wiring.js): only the segments next to a turned part change, and no connection is lost.

**Done when**

- Each action is one undo step. Names never collide (tests for naming and for which wires come along).

### 2.4 Net names, power symbols and notes

**Build**

- A net label names its net, and labels with the same name connect. Net names appear in readings, scope traces, errors and exports.
- Power symbols (+5 V, VCC, VDD and the like) only name a net. They never create a voltage: a source must drive the net, and if none does, the floating-node check says so.
- Text notes on the board, for explaining a circuit.

**Done when**

- A circuit joined only by labels simulates exactly like its wired twin (test).
- A power symbol with no source driving it is reported.

### 2.5 Values as engineers write them

**Build**

- Edit a value on the board itself by tapping its text, or in the panel. Several selected parts of one kind can be edited together.
- Input accepts SI prefixes, as today, and the RKM code of IEC 60062: `4k7`, `2R2`, `1M5`, `4n7`. In value fields and in quick add (`r 4k7`).
- E-series values (IEC 60063, E6 to E192) as an option per part: arrow keys or a slider step through the series, and the series' tolerance is shown.
- The simulated value is exactly the stored value. Only the display rounds.
- Read a number and its prefix as one decimal number, so the stored value is the double nearest what was typed. Today the number is multiplied by a power of ten, which can land one unit in the last place away: `100n` reads as 1.0000000000000001e-7, not 1e-7 (found in step 2.1).

**Done when**

- Parser tests pass for every notation, and bad input is rejected with a message, never guessed.

### 2.6 Adjust and measure while it runs

**Why.** Turning a knob and watching the circuit respond is how people learn and tune circuits.

**Build**

- Potentiometer, trimmer and variable resistor parts, with a wiper slider on the part and in the panel. A slider drag is one undo step.
- Adjusting a value while the circuit runs becomes a breakpoint, as switch events are today, with the physics stated for each part. A resistor or a source steps to its new value. A variable capacitor keeps its charge, so its voltage jumps, unless the circuit holds that voltage (an ideal source across it), in which case a current impulse moves the charge, as when a switch closes onto a capacitor. A variable inductor likewise keeps its flux unless the circuit holds its current.
- Tap to measure on the board: tap a wire for its voltage to ground, tap two wires for the voltage between them, tap a part for its current and power.
- Wire voltages shown on the board with a scale built from core.css tokens.

**Owner decision.** AGENTS.md allows no new interface colours. If a two-sided scale (negative and positive voltages) needs more than the existing tokens, ask first. Decided 2026-12-11: green above 0 V and red below, two new core.css tokens, chosen over a scale from the existing tokens.

**Done when**

- A potentiometer divider moved during a run matches the closed form at each position (test).
- A capacitor changed during a run keeps its charge, and one held by an ideal source moves exactly the charge the new value needs (tests).
- Tap readings equal the panel's readings.

### 2.7 The board fills the window

**Why.** Milestone 1 took infinite_canvas's layout, one sidebar for everything, and the simulator has outgrown it. Measured at step 2.6: the library and a part's panel take turns in one 248 px column; a potentiometer's live readings start 516 px down its panel, out of sight on a 1280 × 720 laptop; the scope covers 24 % of the board's height at 1440 × 900 and 31 % at 1280 × 720; and a phone is left a 142 px board. The instruments, the logic analyzer and the debugger of later phases have nowhere to go. The board is the work, so it gets the window, and the rest appears when it is needed.

**Build**

- The sidebar and the site bar go. The way back to web_tools moves into ⋯.
- The page is split into panes (since 2026-12-28; before, the board filled the window, and everything else floated over it): a header; left, main and right; and a footer as wide as the page. Each is a card with a gap around it. The boards are the main pane, and get all the room that the others leave.
- Some controls are always there, each in a fixed place:
  - the header: the circuit's name, which opens circuits and examples, with undo and redo; run or pause, reset, the time and the speed; which view shows (step 5.1); and ⋯, with New, Open, Save, Paste, Validate, Clear, Keys and web_tools;
  - left: the tools (Select, Pan, Wire, Probe, Measure, Note), and + to add parts;
  - the footer's row, from the left: ✕, which minimizes the footer to this row; a tab for each tool of the circuit: Scope, Sweep, Debugger, Memory, Program, Microcode, Levels, Clock speed, Script, and Problems with how many there are; and zoom, Fit, Voltages and Current.
- Everything else is a surface that opens from what it belongs to, in one fixed pane for each window size (table below). Surfaces are never dragged. One surface per place: opening another in the same place replaces it, and no surface opens from another, as Apple's guidelines ask of popovers (https://developer.apple.com/design/human-interface-guidelines/popovers).
- Transient surfaces (the library, the menus, the selection's panel) close with Escape, with a tap on empty board, or when the next surface takes their place. Sticky ones (the scope, the measurements) stay until closed, because they are watched while working. The status pill stays while there is something to report.
- A pane that opens takes its room from the boards, and what they show stays where it is in the window. The footer is open, or minimized to its row. It has one height for every tool, which its top edge drags, down to the row and up from there, and the browser keeps.
- An action bar above the selection: rotate, flip, copy and delete. For touch, it replaces the Copy button of the sidebar's footer (step 2.3).
- The board knows what is covered. Fit, auto-pan and the board's own labels (the time, the voltage scale, the measurements) use only the area that nothing lies over. Selecting something that its own panel would cover pans the board just enough to show it.
- Places follow the window's width, not the device. From 840 px wide (laptops, desktops, iPad landscape), each surface has the place the table gives it. Below 840 px (iPad portrait, phones) there is no room beside the boards: what opens left and right opens in the footer, with a tab of its own, and menus open over the footer. 840 px is where Google's window size classes put the line between medium and expanded (https://developer.android.com/develop/adaptive-apps/guides/use-window-size-classes).
- Icons with words. The tools are icons alone, because they are used all the time and have keys; hover and long-press show each one's name and key. Everywhere else an icon has a label beside it (except Duplicate and Delete at each circuit in the list, as the owner wants it since 2026-12-29), and actions that are hard to draw stay as words (Validate, Voltages). A label that appears only on hover fails on touch (Nielsen Norman Group, https://www.nngroup.com/articles/icon-usability/).
- Nothing moves that is not physics. Surfaces appear at once, with no slide, fade, blur or bounce, and use the core.css tokens for surface, shadow and radius.
- Keyboard and screen readers: opening a surface moves the focus into it, and Escape returns the focus to what opened it. Tab goes through the page in a fixed order: the boards, the header, the status pill, the tools, the action bar, what is open at the left and the right, then the footer's row, with its top edge, ✕, the tabs and the view controls, and the tool under it. Every surface is a labelled region, or the panel of its tab.
- Today's panels move as they are: the library and quick add into the left place, the selection's panel and the measure list into the right place, the scope into the bottom place, the simulation settings under the run controls, and the status box into the status pill. Steps 2.8 and 2.9 then rework the library and the panel.

| Click or tap | Opens | From 840 px | Below 840 px | Closes |
| --- | --- | --- | --- | --- |
| + or `/` | The library and quick add, one picker from step 2.8 | Left, beside the tools | Footer, with a tab, taller | When a part is picked, or Escape |
| A part, wire, probe or note | Its panel, and the action bar | Right | Footer, with a tab | When deselected |
| Placing a probe, or the tab Scope | Scope | Footer | Footer | Its tab again, the footer's ✕ or its edge, or J |
| Wires and parts, with the Measure tool | Readings on the board, and their list | Right | Footer, with a tab | Clear, with another tool |
| The circuit's name | Circuits, with Duplicate and Delete at each, and examples | A menu under it | A menu over the footer | A choice other than Duplicate and Delete, or Escape |
| The time or the speed | Speed and simulation settings | A menu under it | A menu over the footer | A choice, or Escape |
| Go back in time, beside One clock, or G; and whatever else shows an earlier moment (step 7.7) | The slider over the run so far | A second row of the header | The same | The button again, or G on the slider |
| ⋯ | New, Open, Save, Paste, Import a SPICE netlist (step 9.1), Share and export (step 9.4), Guided labs (step 9.5), Build a computer (step 7.4), Validate, Keys, Format for AI (step 2.10), Clear, web_tools | A menu under it | A menu over the footer | A choice, or Escape |
| The status pill, over the boards, or the tab Problems | Errors, warnings and notices, with Show | Footer | Footer | Its tab again, the footer's ✕ or its edge, or J; the pill stays while there is something to report |
| The tab Sweep, or Show its I–V curve in a part's panel (step 3.3) | The DC sweep, the part's curve, or another analysis: a frequency response, noise, a run in time, a spectrum (steps 8.1 to 8.4), with its setup | Footer | Footer | As the scope |
| Measure it, in a block's panel (step 6.2) | The gate measurements and the timing tables | Footer, with a tab from then on | The same | As the scope; the ✕ of the tab takes the tab away too |
| Test it, in a block's panel (step 6.8) | The test vectors and what came out | Footer, with a tab from then on | The same | As Measure it |
| The tab Memory, or Open it in the panel of a part with a memory (step 7.3) | The memory's words, in a grid | Footer | Footer | As the scope |
| The tab Microcode or Program (step 7.3) | The text and its table, or its words | Footer | Footer | As the scope |
| Build a computer in ⋯ (step 7.4) | The guided build, step by step | Left, beside the tools | Footer, with a tab | Its close button |
| The tab Debugger, or the message that a breakpoint shows (step 7.5) | Steps, breakpoints, what everything has now, and the trace | Footer | Footer | As the scope |
| The tab Levels (step 7.6) | What each part of the circuit runs as, or of the block that one is in | Footer | Footer | As the scope |
| The tab Clock speed (step 7.8) | How fast the clock can run, what that holds for, and the slowest way, which both boards draw | Footer | Footer | As the scope; the way goes from the boards when another tool opens |
| The tab Script (step 9.2) | The circuit's script, and what it gives as it runs | Footer | Footer | As the scope |
| Explain it, in the panel of a part, a wire or a probe (step 9.5) | How the solver finds what is selected: its law, its equations and each iteration | Footer, with a tab from then on | The same | As Measure it |
| Guided labs in ⋯ or on the empty board, or a lab's own circuit as it opens (step 9.5) | The labs, how far each one came, and the lab of the open circuit, step by step | Left, beside the tools | Footer, with a tab | Its close button, or a circuit that is of no lab |

**Owner decisions.** Decided 2026-12-11: this layout is for circuit_simulator only, and infinite_canvas keeps its own; the site bar goes, for the board's sake; phones are supported; surfaces open in fixed places, are never dragged and do not dock for now. AGENTS.md asks every tool to start with the shared site bar, so the owner adds an exception there before this step is built. When it is built, the protocol's DECISIONS retires "layout and tooling follow infinite_canvas". Changed by the owner on 2026-12-28: the page is split into panes, a header, left, main and right, and a footer as wide as the page. Its height was not to be dragged at first; later that day the owner wanted it dragged, and the footer hidden, minimized and maximized as a window on macOS is; on 2026-12-31, that ✕ minimizes it, that − and + go, and that the edge is always there. Since 2026-12-31, by the owner's wish, every tool with a canvas is split into these panes, and they share the styles and the footer, so that what gets better in one does in the others too (AGENTS.md, Design).

**Done when**

- Every surface in the table opens from its trigger, in its place, and closes as the table says, at 1440 × 900, at 1280 × 720, on an iPad in landscape (1180 × 820) and portrait (820 × 1180), and on a 390 × 844 phone (browser tests).
- Two surfaces never share a place, and after auto-pan no surface covers the selection or its action bar (tests at every size).
- With the scope open, the board's free area is larger than at step 2.6 at every one of those sizes (measured; with the panes of 2026-12-28 only on the phone, and the protocol's DECISIONS has the numbers).
- Everything step 2.6 can do can still be done, by Pencil, finger, mouse or keyboard alone, at iPad portrait and phone widths.

### 2.8 The hardware picker

**Why.** Today a part comes from the library or from quick add: two ways to do one job, and neither shows what a part is before it is placed.

**Build**

- One surface for both, opened by + or `/`, with its search field ready. It reads what quick add reads today: `r 4.7k`, `led red`, and `R12` to find a part on the board.
- Categories as labelled icons. Each part is a tile with its schematic symbol and its name, with recent parts first.
- Tapping a tile selects it and shows the part before it is placed: its main values, its model and level, its valid range, its ratings and its source. The "Honest" rule's one tap starts here.
- Place, a second tap or Enter picks the part. The picker closes, and the part stays ready until Escape, so several can be placed in a row, as today.
- From 840 px wide, the list and the selected part's details sit side by side. Below that, the details open in place in the sheet.
- Keyboard: the arrow keys move through the tiles, Enter picks, Escape closes.

**Done when**

- Every part can be found and placed from the picker by keyboard alone, by Pencil alone and by finger alone, at every window size of step 2.7.
- Every number in a part's details comes from its definition in Parts.js, never typed in twice (test).

### 2.9 Readings first in the panel

**Why.** A part's panel puts its explanations before its numbers. RV1's is 423 words long and its live readings start 516 px down, so on a laptop they are out of sight while its wiper turns.

**Build**

- The panel's order: the part's name and type, its live readings, its values, and last its model, level, valid range and source, folded.
- Each value's explanation moves behind an ⓘ beside the value. Nothing is cut: every word stays one tap away.
- Live numbers change in place, without shifting anything around them.
- The same order for wires, probes, notes and several parts selected together.

**Done when**

- At 1280 × 720 and at 390 × 844, every part type's live readings show without scrolling (test).
- Every explanation the panel shows at step 2.6 is still one tap away (test).

### 2.10 Format for AI

**Why.** An AI can then write circuits for the tool, the way infinite_canvas's spec lets an AI write boards. It also pins the file format down.

**Build**

- A "Format for AI" text in the tool, opened from ⋯: what a file holds, every part type with its fields, units and defaults, how wires connect (grid points, T junctions, crossings), and two worked examples.
- The loader accepts drifted names where the intent is clear (type aliases) and lists what it repaired.
- From this step on, AGENTS.md's rule applies: every change to what a file holds updates the spec in the same change.

**Done when**

- The spec's examples open and simulate. Sample files with drifted names open, with the repairs listed (tests).

## Phase 3 · Measuring like a lab bench

### 3.1 Scope 2.0

**Build**

- Probes for a node's voltage, the voltage between two nodes, a branch current (a current clip on a lead) and power.
- Several traces, each with its own scale; autoscale; zoom and pan in time and value, with a pinch on iPad.
- Two cursors showing time, values, Δt, ΔV and 1/Δt.
- Measurements on each trace, each with its definition shown: minimum, maximum, mean, RMS, peak to peak, frequency, period, duty cycle, rise and fall time (10 % to 90 %), and the delay between two traces (at 50 % crossings).
- A trigger for live viewing: a rising or falling edge at a level, in auto, normal or single mode.
- Export the data as CSV (SI units, full precision) and the plot as PNG or SVG.
- Traces draw the solver's accepted points joined by straight lines, and say so.

**Owner decision.** Whether the scope may dock, pushing the board aside instead of floating over it, now that it holds cursors, measurements and a trigger. Until then it floats in the bottom place of step 2.7, with its tall height. Decided 2026-12-17: it keeps floating. Changed 2026-12-28: it opens in the footer of step 2.7, which takes its room from the boards.

**Done when**

- Every measurement passes tests on waveforms with known answers (a sine's RMS is its amplitude over √2; a pulse's duty cycle).
- Exported CSV, read back, equals the data.

### 3.2 Bench instruments

**Build**

- A multimeter (volts, amps, ohms) with the input impedance and burden voltage from a named meter's datasheet, or an ideal meter labeled ideal.
- A bench power supply with a current limit: constant voltage up to the limit, then constant current, showing which mode it is in.
- A function generator (sine, square, triangle, pulse) with the output impedance from a named generator's datasheet.

**Done when**

- A meter on a high-impedance divider reads the loaded value of the closed form.
- The supply's change from constant voltage to constant current matches the closed form.

### 3.3 DC sweep and curve tracer

**Build**

- DC sweep: step a source or a part's value over a range, linear or logarithmic, and plot any quantity. A second, outer sweep draws a family of curves. Each point starts from the previous solution, as SPICE does.
- Curve tracer: the I-V curve of any two-terminal part. After Phase 4, transistor families too: collector current against collector-emitter voltage for steps of base current, and drain current against drain-source voltage for steps of gate voltage.

**Done when**

- Diode and LED curves match ngspice `.dc` references. A nested sweep test passes.

### 3.4 Temperature

**Why.** The protocol promises a visible, changeable temperature. A model without temperature is right at only one temperature.

**Build**

- Temperature scaling for every model as ngspice does it: for diodes, the saturation current through EG and XTI, the junction potential and capacitance, and breakdown; for resistors, the coefficients TC1 and TC2.
- The circuit temperature (default 27 °C) becomes changeable, and a part can override it.
- Each model card states its nominal temperature (TNOM) and the datasheet's test temperature.
- Temperature sweeps.

**Done when**

- Diode and LED results at several temperatures inside each datasheet's range match ngspice references. Resistor coefficients match the closed form.
- The "temperature fixed at 27 °C" decision is retired.

## Phase 4 · Real parts and transistors

Every part in this phase uses its manufacturer's SPICE model or datasheet, with the source cited next to the numbers.

### 4.1 Vendor models and model cards

**Why.** Real parts come as vendor SPICE files: `.model` cards and `.subckt` subcircuits. Reading the files as published avoids copying errors.

**Build**

- A parser for the SPICE subset vendor files use: `.model` (D, NPN, PNP, NMOS, PMOS), `.subckt` with its pins, `.param` and `{expressions}`, continuation lines and comments. Differences between the ngspice, LTspice and PSpice dialects are handled or refused with a clear message. Encrypted models are refused.
- A model library, with the original files kept in a Models/ folder of this tool. Each card records the vendor, the part, the source URL, the file's date or version, its licence and its valid range.
- Subcircuits are flattened when the circuit compiles, and names stay traceable (X1.D2).
- A vendor file is copied into the repo only when its licence allows it; otherwise the part is not added.

**Done when**

- The 1N4148 and the red LED, read by the parser from their makers' SPICE text, still match ngspice. Their makers' terms do not allow a copy of the files here, so the repo keeps the numbers with their source, and a test compares them with the originals wherever those are in Models/Local/ (ignored by git).
- Parser tests cover the subset and every refusal.

### 4.2 Controlled and behavioral sources, op-amps

**Build**

- The four controlled sources (E, F, G, H) and behavioral sources (B: expressions of voltages, currents and time), with exact derivatives for Newton-Raphson.
- An ideal op-amp, labeled ideal.
- A real op-amp from an unencrypted vendor macromodel that runs in ngspice.

**Done when**

- Each source type matches its closed form. An inverting amplifier's gain matches the closed form. The vendor op-amp matches ngspice.

### 4.3 Bipolar transistors

**Build**

- The Gummel-Poon model as ngspice implements it (bjtload.c, bjttemp.c): transport currents, base charge, junction and diffusion charges, series resistances and temperature, with junction limiting on both junctions.
- Parts: 2N3904, 2N3906 and 2N2222A from vendor models, with their absolute maximum ratings.

**Done when**

- Output curves, a common-emitter amplifier's operating point and a saturated switch's turn-on and turn-off times match ngspice. Conservation checks pass.

### 4.4 MOSFETs

**Build**

- The MOSFET levels the chosen vendor models use, starting with ngspice's level 1 (Shichman-Hodges), with ngspice's limiting of gate and drain voltages.
- Parts: N-channel 2N7000 and BS170, and a P-channel partner such as BS250, whichever have usable vendor models. Enough for CMOS gates on a breadboard.

**Owner decision.** ngspice's level 1 uses Meyer's gate capacitances, which do not conserve charge, and the protocol requires charge-based capacitance. The options: a charge-conserving formulation (Ward-Dutton charge partitioning), with its known difference from ngspice stated in the tests; or Meyer's model, labeled as such. Decide before this step starts.

**Done when**

- Drain-current families and a CMOS inverter's transfer curve match ngspice. Switching matches within the stated tolerance. A charge-sharing test conserves charge.

### 4.5 More diodes and LEDs

**Build**

- Zener, Schottky and rectifier diodes from vendor models (for example 1N4733A, 1N5817 and 1N4001).
- LEDs in more colours from their datasheets, each glowing at its dominant wavelength. A white LED's light is a spectrum, not one wavelength, so its colour comes from the datasheet's chromaticity.
- LED brightness from the datasheet's relative-intensity curve, replacing today's labeled proportional approximation, with no cap below the absolute maximum current.

**Done when**

- Each part matches ngspice running its vendor model, and the datasheet's curves at the points the datasheet gives.

### 4.6 Real switches and relays

**Build**

- Switches with contact resistance and bounce from a named switch's datasheet. A datasheet bounds the bounce time but not its pattern, so the pattern comes from the seeded generator and is labeled as such.
- A relay: coil resistance and inductance, operate and release times, and contacts.

**Done when**

- Bounce always stays within the datasheet's bound, for many seeds (test).
- The coil current follows the RL closed form. Switching the coil off without a diode shows its voltage spike; with a diode across the coil, the coil's reverse voltage is clamped to about one diode drop.

### 4.7 Batteries and regulators

**Build**

- Batteries with the open-circuit voltage and internal resistance from a named datasheet. Discharge over time comes only from the datasheet's discharge curves; until then the interface says it is not modeled.
- A linear regulator (78xx family) from a vendor model.

**Done when**

- A loaded battery matches the closed form. The regulator matches ngspice, including dropout.

### 4.8 The 555 timer

**Why.** The clock of most breadboard computers.

**Build**

- A 555 from an unencrypted vendor model that runs in ngspice, with astable and monostable examples.

**Done when**

- Frequency, duty cycle and pulse width match ngspice. The datasheet's design formulas are shown beside the result, with the difference.

### 4.9 DC motors

**Why.** A motor joins the circuit to something that moves. It draws far more current standing still than turning, makes a voltage of its own as it turns, and gives a spike when it is switched off.

**Build**

- A brushed DC motor from its datasheet: winding resistance R and inductance L, torque constant k, rotor inertia J, and the friction that its no-load current overcomes. In SI units, v = R i + L di/dt + k ω and J dω/dt = k i − friction − load, where k ω is the voltage it makes as it turns (its back-EMF).
- Parts: a motor small enough for a 2N2222A to start, whose datasheet gives all five values, such as Faulhaber's 1524 SR or maxon's A-max 16. The FA-130RA of hobby kits follows only if a source is found for its inductance and inertia, which its datasheet leaves out.
- A load on the shaft: a wheel's inertia, and a torque that can change while it runs (2.6), up to holding the shaft still, which takes the current past its continuous rating (5.3). Standing and turning are states that change at an accepted time point, as a relay's armature does (4.6).
- Live readings of speed, torque and where the power goes, and probes for speed and torque, so the scope shows them beside the current (3.1).
- The shaft turns on the board by the angle the engine computed. Where that is too fast for the screen to follow, the board says so and never shows a false slow turn. The switch that stops the current dots stops it too.
- On the breadboard (5.2), it lies beside the board on two wires, at its datasheet's size.
- Not modeled, and said so: the ripple and sparks of the brushes, friction that changes with speed, and the winding's warming, which raises its resistance.

**Done when**

- A start, a change of load and the steady speed match the closed form.
- The datasheet's no-load speed, stall torque and mechanical time constant come out within the rounding of its numbers, and a sweep of the load (3.3) draws its line of speed against torque.
- At every time point, the power taken in equals the heat, the friction, the load's work and what goes into the winding and the rotor.
- Switched off, it gives a voltage spike without a diode and about one diode drop with one. Then it coasts, and its voltage falls with its speed as the closed form says.

### 4.10 Motor drivers

**Why.** One transistor only turns a motor on. Four turn it either way, and switching them fast sets its speed.

**Build**

- An H-bridge of the catalog's transistors, as an example: forwards, backwards, coasting and braking. Both transistors of one side on is a short across the supply, limited by what limits it in reality (5.3).
- Driver chips for breadboards: the L293D, four half-bridges with clamp diodes, and the ULN2003A, seven Darlington switches. From each datasheet: package and pins (as in 6.9), inputs (as in 6.5), the outputs' voltage drop against current, delays, diodes and ratings.
- Speed set by pulse-width modulation, from the function generator (3.2) or the TLC555 (4.8).

**Done when**

- Each chip matches its datasheet's function table, voltage drops and delays at the points the datasheet gives.
- Under pulse-width modulation, the motor's mean current and its ripple match the closed form. A braked motor and a coasting one each stop in the time their closed forms give.

### 4.11 Stepper motors

**Why.** A stepper turns in steps of a known size, so logic can place a shaft and a program can move something.

**Build**

- A two-phase stepper motor from its datasheet: each winding's resistance, inductance and back-EMF, the holding torque, the detent torque it has with no current, and the rotor's inertia. Each winding's torque and back-EMF follow the rotor's angle as a sine. Faulhaber's AM1524 gives all of these. The 28BYJ-48 of hobby kits follows only if a source is found for its inductance, back-EMF and inertia, which its datasheet leaves out.
- Full and half steps, from the driver chips of 4.10 and a sequence made by 74-series flip-flops (6.9).
- The rotor swings into each step, and loses steps when it is driven too fast or loaded too much. Its panel shows the angle the currents ask for beside the angle it has.
- An example in which the reference computer (7.4) turns the motor: a program of nine words, LDI and OUT for each of four steps, then JMP.

**Done when**

- The holding torque that its back-EMF gives is the datasheet's, within the rounding of its numbers. Small swings about a step have the frequency that the torque's slope and the inertia give.
- A load raised slowly pulls the rotor out of step at the holding torque, and not before. A run of steps matches ngspice solving the same equations.

## Phase 5 · The breadboard

### 5.1 Breadboard view

**Build**

- Breadboards are parts on the same board: the BusBoard BB830 (the board in Ben Eater's computer kits) with its geometry and connectivity from its datasheet, plus smaller boards from named products. Each board shows whether its rails are split.
- A part's leads drop into holes, each strip of connected holes is one node, and jumper wires run from hole to hole.
- One netlist is the truth. A part exists once and has a place in each view. A connection made in one view but missing in the other shows there as a dashed line (a ratsnest line, as in Fritzing), worked out from the one netlist and never stored per view. In Fritzing, edits made in more than one view could leave the views disagreeing.
- Switch between the schematic and the breadboard; on a wide screen, see both side by side.

**Done when**

- A circuit built only on a breadboard simulates exactly like its schematic twin (test). The dashed lines show exactly the missing connections (tests).
- Placing leads into holes is precise with Pencil and finger at iPad zoom levels.

### 5.2 Parts that look like the real ones

**Build**

- Resistors with colour bands from their value and tolerance (IEC 60062); ceramic and electrolytic capacitors, with the polarity stripe; diodes with the cathode band; 3 mm and 5 mm LEDs, flat side at the cathode; DIP chips with the pin 1 notch and dot; switches and potentiometers. Leads bend to the 2.54 mm hole pitch.

**Owner decision.** These colours show physical objects, like the LED glow, not interface chrome. AGENTS.md's "no new interface colours" rule needs this exception recorded. Decided 2026-12-22: yes, on physical objects only; AGENTS.md records it.

**Done when**

- Band colours are tested against IEC 60062 for every E-series value and tolerance.

### 5.3 Mistakes behave like the real thing

**Build**

- A short is limited by whatever limits it in reality (the supply's current limit, a battery's internal resistance), never infinite and never hidden.
- A reversed part behaves as its model says. A part past its absolute maximum ratings is shown damaged, with the reason, and can be replaced.
- A lead that misses a hole, or two leads in one hole, is flagged. The breadboard's contact current rating comes from its datasheet.

**Done when**

- Each mistake has a test circuit with the expected result and message.

### 5.4 Breadboard parasitics

**Build**

- Contact resistance and the capacitance between strips, from sourced measurements or datasheets, as an option. When it is off, the interface says they are left out. If no source can be found, this step ends with that label only.

**Done when**

- The values are cited in REFERENCES, and a fast-edge test shows their effect against a closed form.

## Phase 6 · From transistors to logic

The protocol's levels (analog, switch, gate, block) become real here, each tested against the level below.

### 6.1 Blocks (hierarchy)

**Why.** A computer is built from blocks inside blocks. No one draws thousands of transistors on one sheet.

**Build**

- Make a block from a selection. Its pins come from net labels or port parts, and an automatic symbol puts the pins on its sides by direction.
- Zoom in on a block to see what is in it and edit it there, with the path to where one is (since 2026-12-28; before, a block opened on a sheet of its own, with a breadcrumb back). Every instance is on its own: an edit changes the one that it is in and no other, and a copy starts out as its original is (since 2026-12-29; before, an edit changed every instance, and one could override parameters, a resistor's value, for example).
- A project (1.2) holds the top circuit and its block definitions. Copying a block to another project carries its definition along.
- Probes and readings work inside instances (X1.R2).

**Done when**

- A circuit built from blocks simulates exactly like its flat twin (test). Undo works across levels.

### 6.2 Logic gates from transistors

**Build**

- Library blocks made from Phase 4 parts: CMOS inverter, NAND, NOR and transmission gate; resistor-transistor and diode-transistor logic from bipolar transistors.
- Standard measurements, each with its definition: the transfer curve; input thresholds V_IL and V_IH at the points of slope −1; output levels; noise margins; propagation delays at 50 % crossings for a stated input slope and load; energy per switching event.

**Done when**

- Every measurement matches ngspice for the same circuits. These blocks become the ground truth for 6.4 and 6.6.

### 6.3 Gate-level engine

**Build**

- Event-driven simulation with the IEEE 1164 values (U, X, 0, 1, Z, W, L, H, -), resolution of several drivers on one net, inertial delay (a pulse shorter than a gate's delay does not pass) and transport delay where stated, and a deterministic order of events.
- Logic parts: gates, buffers, tri-state buffers, latches and flip-flops with setup, hold and pulse-width checks (a violation gives X and a warning), clocks, logic inputs, LEDs and 7-segment displays.
- Buses: multi-bit wires, splitters, bus labels, and values shown in binary, hex or decimal.
- It runs in the worker beside the analog engine. A floating CMOS input is X, never 0.

**Done when**

- Every part passes truth-table tests. Tests cover delays, inertial rejection, bus splitting and multiple drivers.
- Events per second are benchmarked against a target. Step 1.1 set none, so it was set with this step: 1,000,000 a second.

### 6.4 Timing from transistors (characterization)

**Build**

- Run a transistor-level block over a grid of input slopes and output loads, and record its delay and output-slope tables, input capacitance and switching energy. This is the method of the Liberty format's nonlinear delay model.
- The gate-level model reads those tables. The measurement setup is saved with them, so they can be made again.

**Done when**

- For test circuits (inverter chains, NAND trees), gate-level timing matches the transistor level within a stated error.

### 6.5 Analog meets digital

**Build**

- A digital input reads an analog voltage with the logic family's thresholds at the simulated supply voltage, from the datasheet. Between the thresholds, it reads X.
- A digital output drives an analog node with the datasheet's output characteristics (output voltage against current, rise and fall times), so an LED on a logic output is solved as a circuit. Output current beyond the datasheet's limits is flagged.
- Bridges go in automatically where levels meet, and the board shows them.

**Done when**

- Thresholds and drive match the transistor-level builds of 6.2 and the datasheet values.

### 6.6 Switch-level engine

**Why.** Analog simulation of thousands of transistors is too slow to run programs. Switch level keeps every transistor and runs fast; Visual6502 simulates a real processor this way, in a browser.

**Build**

- Bryant's model: transistors as switches with strengths, nodes that hold charge with relative sizes, and X wherever the result is unknown. Timing comes from an RC model of each switch and node, as in IRSIM, with values from characterization (6.4).
- Transistor-level blocks run at switch level without redrawing.

**Done when**

- Every cell in the library gives the same logic as at the transistor level for every input pattern, charge-sharing cases included. The timing error against the transistor level is stated for each cell.
- A few thousand transistors run at interactive speed. Step 1.1 set no target, so it was set with this step: 100,000 changes of a node's value a second for about 4,000 transistors of static gates, and 30,000 for as many in clocked flip-flops.

### 6.7 A level per block, proven

**Build**

- Each block instance picks its level: analog, switch, gate, or behavioral where one exists. One circuit mixes levels through the bridges of 6.5.
- "Check levels" runs a block at two levels and compares them: every input combination for combinational blocks up to a stated size; directed and seeded random sequences for sequential ones. The result is saved with the block, and a higher level cannot be picked until its check passes.

**Done when**

- Every library block carries a passing check. A deliberately wrong behavioral model is caught (test).

### 6.8 Logic analyzer and test benches

**Build**

- A logic analyzer: timing diagrams of signals and buses, cursors, the time between edges, X and Z drawn distinctly, glitches marked.
- Test vectors for each block in a table (inputs, expected outputs, clock steps, don't-cares), as Digital's test cases work. They run from the block, from Validate, and in Node from Tests/run.js.

**Done when**

- A failing vector shows the first mismatch, with its time and signal. Every library block has vectors.

### 6.9 74-series chips

**Build**

- The chips a breadboard computer needs, starting with the parts list of Ben Eater's 8-bit computer: 74LS00, 04, 08, 107, 138, 139, 157, 161, 173, 245, 273 and 283, the 74189 RAM, the 28C16 EEPROM and the 74HC595.
- For each chip: its DIP pinout; its logic, from the datasheet's function table; a gate-level build from the datasheet's logic diagram where one is given, checked equal to the chip's model (6.7); its timing (typical and maximum propagation delays at the datasheet's supply, load and temperature); and its electrical values for the bridges (input thresholds, output levels and currents, supply current).

**Owner decision.** Start with 74LS (the reference computer's family), then add 74HC and 74HCT, or the other way round. Built 2026-12-23 with 74LS first; the 74HC595 comes with the values of its own family, and the 74189 is a 74F189, the only sheet of it with typical and maximum times. 74HC and 74HCT were added on 2026-12-28: the 15 numbers that are here in 74LS, each in both families, and the 595 in 74HCT, from the datasheets of one maker and with the pins of their 74LS chips. No datasheet of a 74HC189 or 74HCT189 was found, and an EEPROM is of no logic family.

**Done when**

- Every chip passes its function-table tests. Timing and pinouts are checked against each datasheet.

## Phase 7 · A computer

### 7.1 Arithmetic and memory blocks

**Build**

- Library blocks built from gates, with transistor-level twins where useful: half and full adders, ripple-carry and carry-lookahead adders, an ALU, SR and D latches, edge-triggered D flip-flops, registers with enable, counters, shift registers, a six-transistor SRAM cell and a small RAM array.

**Done when**

- Every block passes its vectors and its level checks. The delays of ripple-carry and carry-lookahead adders are measured and compared.

### 7.2 Clock and run control

**Build**

- A 555 clock module: astable with a speed potentiometer, a debounced single-step button, and mode selection. The 555 is analog and the rest digital (6.5).
- Run controls: one clock, N clocks, or run at a set frequency, with the real speed shown beside the simulated one.

**Done when**

- The clock frequency matches 4.8's references. A bouncing step button (4.6) gives exactly one clean clock edge.

### 7.3 Memory contents, microcode and an assembler

**Build**

- A memory editor for ROM, EEPROM and RAM: a hex grid, import and export of .bin and Intel HEX files, and reads and writes highlighted while running.
- A microcode table (control signals by instruction and step) that writes the EEPROM images a SAP-1-style computer needs.
- An assembler for the reference computer: mnemonics, labels and numbers, errors with line numbers, and output straight into memory.

**Done when**

- Files survive a round trip (tests). Every instruction has assembler tests. The microcode output is tested.

### 7.4 The reference computer

**Build**

- An 8-bit SAP-1-class computer: the architecture from Malvino and Brown's Digital Computer Electronics, which Ben Eater built on breadboards from 7400-series chips. Ours is our own build, drawn from the datasheets, on simulated BB830 breadboards with the chips from 6.9.
- Modules as blocks: clock, registers, ALU, RAM and memory address register, program counter, instruction register, output display and control logic.
- Example programs (add, count, Fibonacci) and a guided build, module by module, each module with its tests.

**Done when**

- The example programs give the expected output, in the browser and in Node. Every module's vectors pass.

### 7.5 Debugger

**Build**

- Breakpoints on bus values, the program counter, memory access or any signal condition. Step by clock, microstep or instruction. Register, memory and bus views, and an execution trace.
- Bus contention: two drivers enabled at once gives X and a warning, with the current that would flow, from the drivers' output models (6.5).
- Energy per instruction from the characterized switching energy (6.4), labeled with its source.

**Done when**

- Breakpoints and contention have tests. The trace of an example program matches its expected instruction sequence.

### 7.6 All the way down to transistors

**Build**

- Swap any module, or every gate, for its transistor-level block at switch level, and run the same programs. Levels can be mixed: for example, the ALU at switch level and the rest at gate level.

**Done when**

- The example programs give identical results at gate level and at switch level (tests), and the timing differences are shown.

### 7.7 Going back in time

The owner's choice of 2026-12-30: "Drag a slider back through a digital run to the moment something went wrong."

**Build**

- A slider over the whole run so far. Drag it back, and the board, its switches, the scope, the logic analyzer, the debugger, the memories and the list of problems show that moment.
- Other ways to the same place: from clock to clock, a clock or a time that is typed, a press on the times under the scope and the timing diagram, a row of the debugger's trace, the last breakpoint, microstep or instruction, and the moment of a problem in the list.
- From an earlier moment the run goes on as it went, or in another way where a switch or a value is changed there.

**Done when**

- Looking back changes nothing: each example that is looked back into is the same to the last bit as one that is not, and one that is changed at an earlier moment is the same as one to which that was done at first (tests).
- In the example Going back in time: a wrong count, the pulse of 18.4 ns that is to blame is found from the wrong number alone, and from the clock before it the run goes on with the right one.

### 7.8 The highest clock speed

The owner's choice of 2026-12-30: "Find the slowest path between two clock edges, show it on the board, and give the highest clock speed that still works."

**Build**

- The highest clock speed of any circuit whose logic runs as gates or from a text, worked out from the delays on every way from one edge of the clock to the next, with the chips as they are set and with the slowest that their datasheets allow.
- The slowest way, step by step, and drawn on both boards, through the blocks and over the breadboards' contacts and jumpers.
- Beside it what the number does not cover: what is set by hand, what no way leads through, and where two things race and a slower clock does not help.

**Done when**

- At the speed that it gives, circuits do what they do with a slow clock: the reference computer with its six programs, the counters and random circuits, those with loads on their wires too (tests).
- In the example Reference computer it names the way from the control ROM through the ALU to the zero flag, 564 ns, and the line is on both boards.

## Phase 8 · Analog in depth

### 8.1 AC analysis and Bode plots

**Build**

- Small-signal analysis around the DC operating point: complex nodal equations over a frequency sweep (linear, per decade or per octave), and Bode plots of magnitude in dB and phase, with cursors (for the −3 dB point, for example).

**Done when**

- An RC low-pass filter matches its closed-form response, including f_c = 1 / (2 π R C). Amplifiers match ngspice `.ac` references.

### 8.2 Sweeps, tolerances and Monte Carlo

**Build**

- Step any value (a list, linear or logarithmic) and overlay the results.
- Tolerances per part, with the distribution stated, and seeded Monte Carlo runs with histograms of any measurement.

**Done when**

- A sweep matches separate runs exactly. The same seed repeats a Monte Carlo run bit for bit.

### 8.3 Fourier analysis

**Build**

- The spectrum of a stretch of transient, with the window function, resampling and resolution stated, and harmonic distortion.

**Done when**

- Pure tones and square waves match their known spectra (a square wave's odd harmonics fall as 1/n).

### 8.4 Noise analysis

**Build**

- Thermal noise (4 k T R), shot noise (2 q I) and flicker noise (SPICE's KF and AF parameters), carried through the small-signal circuit, referred to the output and to the input.

**Done when**

- A resistor's noise matches 4 k T R. Circuits match ngspice `.noise` references.

### 8.5 Coupled inductors, transformers and crystals

**Build**

- Mutual inductance (SPICE's K element), transformers from their datasheets, and crystals as their datasheet's equivalent circuit (the Butterworth-Van Dyke model).

**Done when**

- Coupled-inductor and resonance closed forms match. Transformer and crystal examples match ngspice.

### 8.6 Transmission lines

**Build**

- A lossless transmission line as in SPICE, and the protocol's warning when wiring is long compared with the wavelength of the fastest signal.

**Done when**

- Reflections of a step into a mismatched line match the closed form.

### 8.7 Gear integration

**Build**

- Gear integration (BDF2) beside the trapezoidal rule, as ngspice's `method=gear`, for stiff circuits.

**Done when**

- The closed-form tests pass with both methods, and results match ngspice run with `method=gear`.

## Phase 9 · Share, teach and scale

### 9.1 SPICE netlists in and out

**Build**

- Export any circuit as an ngspice netlist, the same kind of text the references use. Import a SPICE netlist as a block, with pins from its ports and no drawing needed.

**Done when**

- Round trips through ngspice give the same results (tests).

### 9.2 Scripting

**Build**

- A documented JavaScript interface to build circuits, run analyses, measure and check results, in the page and in Node.

**Done when**

- Tests/run.js uses it, and the examples in its documentation run as tests.

### 9.3 ngspice in the browser (optional)

**Build**

- A WebAssembly build of ngspice (EEcircuit shows that ngspice runs in a browser this way), used as an on-demand cross-check of any circuit: "Compare with ngspice".

**Owner decision.** Whether the build's size and licences fit the repo rules: no build step, and third-party assets copied in with a licence credit. Decided 2026-12-27: not built. The tool itself should become people's first choice. What step 9.1 has, the export and import of SPICE netlists, stays available, and the tests go on comparing the engine with ngspice's results.

**Done when**

- The comparison agrees within the stated tolerances for every example circuit.

### 9.4 Share, embed and export

**Build**

- Share links that carry the whole circuit in the URL itself, since the repo has no server. An embed mode for iframes, read-only with run controls. PNG and SVG of schematics and breadboards, and a print layout.

**Done when**

- A shared link reopens the exact circuit (test). Exports match the screen.

### 9.5 Explain mode and guided labs

**Build**

- Explain any part or node: the equations it adds, its operating region and its Newton iterations; for small circuits, the matrix itself.
- Guided labs, from Ohm's law up to the computer, each checked by the tests.

**Done when**

- Every number an explanation shows is the engine's own. Each lab passes its checks.

### 9.6 Uzbek and Russian

**Build**

- Interface text through the shared /Scripts/Languages files, as hifz_tracker does.
- Decide how decimals are written in each language. If one writes a decimal comma, the value parser must still read every value exactly.

**Owner decision.** When to do this step. The later it comes, the more text it must convert; it can move earlier. Decided 2026-12-27: not now. English only, at the moment and for a while, so no text is prepared for translation.

**Done when**

- Every interface string is translated. Parser tests cover both decimal marks.

### 9.7 Accessibility

**Build**

- Every action works from the keyboard (select, move, wire, edit values). Panels, readings and errors have screen-reader labels. Reduced motion stops the current dots. Contrast is checked.

**Done when**

- A full session of building and measuring works by keyboard alone, and a screen reader announces readings and errors.

### 9.8 Performance at scale

**Build**

- Partitioning, so the quiet parts of a circuit cost nothing, as an option; typed-array device storage; SPICE's device bypass as an option, with its effect measured against the tests.
- WebAssembly kernels only where they give identical results: tried, and left out. They do give them, and run the solver's loops 2.2 to 2.5 times as fast in Chrome's engine, but 1.0 to 1.25 times in Safari's. So a large circuit would gain 15 to 25 %, in Chrome alone, for a binary file that nobody can read.

**Done when**

- The benchmark targets are met. Step 1.1 set none for the analog engine, so they were set with this step: 1,000,000 transistors a second, each with its share of the solver's work, and a circuit of 1,000 inverters, ten of which move, 20 times as fast with its quiet parts at rest. Measured: 1,450,000 a second, and 30 times.
- Results stay within the stated tolerances, and stay bit for bit the same wherever an optimization claims to be exact.

### 9.9 Transistors inside a chip

**Build**

- A real, open chip process for transistor-level chip design: the SkyWater SKY130 kit, whose BSIM4 models run in ngspice, as the protocol names it.

**Done when**

- SKY130 gates match ngspice running the kit's models.

## Later, not scheduled

- Hardware description languages: export gate-level blocks as Verilog (Digital and Logisim-evolution both export HDL).
- Microcontrollers on the breadboard.
- Heat sinks, and the heat that one part gives another. Parts warm up from their own power since 2026-12-30.
- Photodiodes, phototransistors, optocouplers and speakers.
- Hobby servos, such as the SG90. Its datasheet gives a speed and a torque but nothing of the motor and the control circuit inside, so a source has to come first.

## Not planned

- Anything that needs a server or third-party requests at runtime: collaborative editing, cloud storage, accounts. AGENTS.md: tools work offline and stay private.
- A build step, a package manager or a framework (AGENTS.md).
- PCB layout. KiCad and Fritzing do it well; 9.1's netlist export can feed them.
- Looks without physics: decorative animation, effects, or numbers the solver did not compute (protocol: NEVER).
- Align and distribute tools: tried in infinite_canvas and not wanted.

## Prior art we learn from

- **ngspice** (https://ngspice.sourceforge.io): the reference for every analog model and algorithm. Its results are our reference data.
- **Falstad's CircuitJS** (https://falstad.com/circuit/): immediacy. Sliders that change values while the circuit runs, "View in scope" on any part, circuits shared as links, and embedding in other pages.
- **EveryCircuit** (https://everycircuit.com): a canvas-first simulator on phones, tablets and the web. Its controls come with the selection, and a knob turns a value while the circuit runs.
- **LTspice**: the bar for professional analog analysis: its waveform viewer, measurements and parameter steps.
- **Digital** (https://github.com/hneemann/Digital): test cases inside the circuit, measurement graphs, a single-gate mode for analyzing oscillations, and VHDL and Verilog export.
- **Logisim-evolution** (https://github.com/logisim-evolution/logisim-evolution): hierarchical subcircuits, a chronogram of signals, and a large component library that includes TTL chips.
- **Fritzing** (https://fritzing.org): breadboard and schematic views of one circuit, with ratsnest lines. Its view-sync bugs are why every view here comes from one netlist.
- **Wokwi** (https://docs.wokwi.com/wokwi-ci/cli-usage): a text diagram file plus a command-line runner for automated tests. Circuits handled like code.
- **Visual6502** (https://github.com/trebonian/visual6502): switch-level simulation of a real processor's transistors, in a browser.
- **EEcircuit** (https://github.com/eelab-dev/EEcircuit): ngspice compiled to WebAssembly, running in a browser.
- **SAP-1 and Ben Eater's 8-bit computer** (https://eater.net/8bit/parts): the reference computer, and a real parts list for it.
- **KLU** (T. A. Davis, E. Palamadai Natarajan, Algorithm 907, ACM Transactions on Mathematical Software 37(3), 2010, https://doi.org/10.1145/1824801.1824814): the design of a sparse solver for circuit matrices. It is the default solver in Sandia's Xyce simulator.
