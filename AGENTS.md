# AGENTS.md

Rules for anyone changing this repo: people and AI coding agents alike.
Read this file before making any change. It is the single place for repo-wide rules.

## How this file works

- The owner adds rules here over time. Put each rule under the section it belongs to, one line, written as an instruction. Add the reason when it is not obvious.
- Rules here apply to every tool. A tool may add its own rules in a protocol block at the top of its script (see "Tool protocol blocks"). That block adds detail; it does not override this file. If the two conflict, stop and ask.
- Agents: when a change creates a new repo-wide convention, propose adding it here. Do not add rules on your own.

## Repository

- Static site served by GitHub Pages at https://woxroox.github.io/web_tools/. No build step, no package manager, no framework.
- Layout: `index.html` (tool list), `styles/core.css` (shared design layer), `styles/panes.css` with `Scripts/Panes/` (shared layout of the tools with a canvas, see "Design"), `SVG/` (every SVG of the tools, see "SVGs"), `images/Favicon/` (the site's own icon), `source/<tool>/index.html` (one folder per tool).
- Never rename a tool folder. Its URL is public and people link to it.
- Each tool is one self-contained `index.html`: its own `<style>` and `<script>` inline, plus the shared `core.css`, `SVG/` and, in a tool with a canvas, the panes. The one exception is `circuit_simulator` (see Decisions).
- Tools work offline and stay private: no CDNs, no external fonts, no analytics, no requests to third parties at runtime. Third-party assets are copied into the repo with a license credit in a comment: SVGs into `SVG/`, anything else into the tool's file.
- Use relative paths such as `../../styles/core.css`. The site is served under `/web_tools/`, so root-relative paths (`/styles/...`) break on GitHub Pages.

### Adding a new tool

1. Create `source/<tool_name>/index.html`.
2. Copy the `<head>` pattern from an existing tool: favicon links, `theme-color`, a `title` and a `meta description`, and `../../styles/core.css`.
3. Start the body with the shared `site_bar` navigation, unless the owner has decided otherwise for the tool (see Decisions). A tool with a canvas has the panes instead (see "Design"), and its ⋯ menu links back to web_tools.
4. Add the tool to the list in the root `index.html`, alphabetically and ignoring case.

## SVGs

Every SVG lives in `SVG/`, one `.svg` file per drawing. `SVG/SVGs.js` is the list of them, and the SVGs tool (`source/SVGs/index.html`) shows, searches and adds them.

- When a tool needs an SVG, look in the library first. If it is not there, add it there, then use it. Never paste SVG markup or path data into a tool.
- Use one with `<svg class="glyph" aria-hidden="true"><use href="../../SVG/server.svg#svg"></use></svg>`. It takes the color of the text around it, and its size from the page's CSS. "Copy code" in the SVGs tool gives the right markup for each: the few with a gradient, a clip path or a mask need an `<img>`.
- To add one, put `SVG/<name>.svg` and its line in `SVG/SVGs.js` in the same change. The SVGs tool makes both from any `.svg` file; the header of `SVG/SVGs.js` describes both.
- Icons are Material Symbols, Rounded style, filled, so that all have the same weight.
- Never rename or delete one. Pages and saved infinite_canvas boards ask for it by name.
- An icon that script shows later, such as in a menu, also goes into the page's markup once, hidden, so that its file loads with the page and still shows offline.
- What code computes stays in code: charts, connectors, a circuit's symbols. The library is for drawings that are always the same.
- Test pages over http: run `python3 -m http.server` in the repo and open http://localhost:8000/. Opened from disk they have no icons, because browsers do not load SVG files that way. After a change in `SVG/`, reload without the cache (Ctrl or Cmd + Shift + R).

## Design

- Use the tokens in `styles/core.css`. Do not introduce new colors for the interface. The one exception is the physical objects that `circuit_simulator` draws (see Decisions).
- The palette follows the owner's Portfolio repo. There is one accent for the whole site, and it is monochrome. Red is reserved for errors and destructive actions.
- Use the radius, shadow and spacing tokens rather than new values.
- Tool-specific layout lives in the tool's own `<style>` block. Move anything that becomes shared into `core.css`.
- Give every tool with a canvas, such as a board or a diagram, the shared layout in panes: a header; under it left, main and right; and a footer. It is in `styles/panes.css`, `Scripts/Panes/Footer.js` and `Scripts/Panes/Panes.js`, whose header says what markup a page needs.
- Improve that layout in the shared files, not in one tool, so that every tool with a canvas gets better with it. Try all of them after a change: `circuit_simulator`, `ERD_generator` and `infinite_canvas`.
- In a tool with a canvas, put what is pressed only now and then, such as Open, Save, Export or Auto layout, into the ⋯ menu at every window size, and not into the header. The canvas needs the most space.
- When a menu opens another one, keep the first open and put the second beside it, level with its row, so that nobody loses their place. Where there is no room for both, as on a phone, put it under the row. The row stays marked while the second is open, and ends with `chevron_right`; a choice closes both. Use the Popover API, which keeps the first one open, and closes the newest one on Escape. Where a page loads `Scripts/Panes/Panes.js`, that does all of this from the markup, and its header says how.
- A tool may have its own UI and UX, and depart from a shared pattern such as the site bar or another tool's layout, when the owner decides so. Record the exception and its reason in the tool's protocol block, and under Decisions below when it departs from a rule in this file. The tokens, the icons and the rules on input and text still apply.
- Interface text is sentence case, in plain words.
- Every tool must work with mouse, keyboard, touch, and Apple Pencil on iPad. Keep touch targets large enough for a fingertip.

## Code style

These apply to code you write or change. Do not reformat untouched legacy code.

### All languages

- snake_case for every identifier you define. Built-in APIs keep their own names.
- No vertical or columnar alignment. Separate tokens with a single space.

### JavaScript

- Vanilla JavaScript only, no frameworks.
- Tabs for indentation.
- Always end statements with a semicolon. Do not rely on automatic semicolon insertion.
- A single-statement `if` has no braces. Keep it on one line when short; otherwise put the body on the next line, indented one tab.
- Use braces when the body has several statements, when an `else` would be ambiguous, or when any branch of an `if` / `else` chain needs them (then brace every branch).
- Single-line comments use `// comment`.
- Multi-line comments put `/*` and `*/` on their own lines, with the text between indented one tab and no leading `*` on each line.
- Imports use root-relative paths (`"/path/b.js"`), not `./` or `../`, unless technically necessary. Tool pages are single files, so this rarely comes up.

### Python

- Tabs for indentation, no type hints.

### PostgreSQL

- Always wrap table names in double quotes.
- Do not alias tables or columns unless it is technically necessary.

## Working on a change

1. Read this file, then the protocol block of the tool you are changing.
2. Keep saved data backward compatible. New stored fields are optional and have a default. Never rename or repurpose a stored key. Files saved by older versions must still open.
3. When you change a tool's architecture, invariants or the places a feature touches, update that tool's protocol block in the same change.
4. When a feature is added, removed or declined, record it in the tool's decisions list, so it is not added back by accident.
5. If the tool publishes a spec for AI (a description of its file format that other AIs read to write files for it), update that spec in the same change whenever what a file can hold, or how a file is read, changes. A stale spec makes AIs write broken files.
6. Keep the change scoped to what was asked. No unrelated refactors.
7. Before finishing: no console errors, test with mouse and touch, reload the page, and check save, open and export where the tool has them.

## Tool protocol blocks

A tool with enough internal structure keeps a protocol block as the first thing inside its `<script>`. It holds:

- a map of the script's sections, in order;
- invariants that must not break;
- checklists for common changes (for example, "adding an element type");
- the spec for AI, if the tool has one, and which code feeds it;
- a manual test list;
- decisions: features added, removed or declined, and why.

Tools that have a protocol block:

- `source/calendar/index.html`
- `source/circuit_simulator/index.html` (scientific accuracy is its first rule: read the whole block before any change; also publishes a spec for AI: "Format for AI" in ⋯, built by `Spec.text()` in `JavaScript/Spec.js`)
- `source/ERD_generator/index.html`
- `source/hifz_tracker/index.html`
- `source/infinite_canvas/index.html` (also publishes a spec for AI: "Format for AI" in the footer, built by `format_spec()`)
- `source/JS_Scratchpad/index.html`
- `source/JSON_beautifier/index.html`
- `source/SVGs/index.html`

## Decisions (repo-wide)

- `favicon_generator` was renamed to `favicon_and_OGP`. This is the one allowed exception to the no-rename rule; the old URL is handled by the owner.
- `circuit_simulator` may be split into several files, such as `source/circuit_simulator/JavaScript/Engine.js`. Every file of the tool stays inside `source/circuit_simulator/`; shared repo files (`core.css`, `panes.css`, `Scripts/Panes/Footer.js`, `Scripts/Backgrounds/Background.js`, `SVG/`) stay shared. This is the one allowed exception to the one-file rule.
- The layout in panes is the UI of every tool with a canvas, and shared by them, since 2026-12-31. `circuit_simulator` has the styles and the footer of it, but its own `Surfaces.js` in place of `Panes.js`, because what opens there is made anew each time.
- `circuit_simulator`, `ERD_generator` and `infinite_canvas` have no site bar, so their panes have the whole window; their ⋯ menus link back to web_tools.
- `circuit_simulator` draws the physical objects on its breadboard in their real colors: resistor bands, wire insulation, boards and part bodies (its roadmap step 5.2, decided 2026-12-22). They show a thing as it is, like an LED's glow, and are not the interface: buttons, panels and text keep the `core.css` tokens and the single accent.
- All SVGs moved out of the tools into `SVG/` on 2026-12-26, so that each drawing exists once and every tool can use it. The price is that pages opened from disk have no icons.
