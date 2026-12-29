# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- circuit_simulator: the picker puts blocks of the reference computer before a chip whose name is typed without its last letter. 74LS161 finds the Program counter and the Control logic, which hold that chip, before the 74LS161A, and 74LS173 three registers before the 74LS173A. To see it, press / on the board, type 74LS161 and press Enter: a Program counter is placed. A way around it: type 74LS161A or 161.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
