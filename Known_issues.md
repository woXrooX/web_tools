# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- circuit_simulator and infinite_canvas in Safari: a tool that is left within about 0.3 s after a change can go on loading for good when it is opened again in the same tab, also after a reload. To see it, type the address of another page into the address bar, scroll the board with the mouse, press Enter at once, and then open the tool again. The reason: a save is under way as the page goes, and Safari's engine then never answers the next page's request for the database (`save_board` in infinite_canvas/index.html; `App.#save` and Store.js). In a try with infinite_canvas it no longer happened once the page that goes aborted its transactions and closed the database: 0 times of 60, and 11 times without that. A way around it: open another page in that tab, and then the tool. Seen in Safari's engine on Linux, not tried in Safari itself.

## Not tested yet

- Every tool on a real iPad or iPhone, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- Every tool in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- Printer_Test with a real printer. Its USB connection was only imitated.
