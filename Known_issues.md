# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- circuit_simulator: a chip that is set to its gates can ask for more time around its clear than its datasheet does. It then warns of a broken rule where none was broken, and its outputs are unknown. Between the end of a clear and the clock's edge it is 3 to 10 ns more for the 74LS173A and, in 74HC and 74HCT, the 107, the 273 and the 595; for the length of a clear 4 or 5 ns more for the 74LS161A and the 74HC273. The reason: a flip-flop at the gate level has one time that its data and its clear need before the clock, and one for a pulse of its clock and of its clear. To see it, connect one logic input to nCLR of a 74HCT273 and, through two inverters, to its CLK, set the chip to Gates and switch the input from 0 to 1. A way around it: leave the chip at Behavior, where every chip starts, which has the datasheet's times.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
