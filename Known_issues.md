# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

Nothing that we know of.

## Not tested yet

- Every tool on a real iPad or iPhone, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- Every tool in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- Printer_Test with a real printer. Its USB connection was only imitated.
