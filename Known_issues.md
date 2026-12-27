# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- **circuit_simulator: small parts on the schematic can't be clicked or tapped.** A press within 12 pixels of a pin takes the pin, so a part that is drawn that small can't be selected, and a button can't be pressed. To see it, open "Reference computer", press Fit and click STEP. It is worst on a phone, where Fit draws every part small. Until it is fixed: zoom in first, or on a keyboard go to the part with . and , and press Enter.
- **circuit_simulator: a slow 555 timer can flicker at an edge.** A timer that takes about a second for a cycle passes its threshold slowly. In about one such run in ten, one edge of its output comes as up to 25 changes within some microseconds, so a counter behind it can count too far. To see it, open "555 flasher on a breadboard", set R2 to 68.1 kΩ and let "Run in time" go from 0 to 5 s with 1000 points: the edge at 0.8585 s is some 15 changes. Until it is fixed: press the time beside Run, and set RELTOL to 1e-4 under Simulation. None of 60 such runs did it then.
- **circuit_simulator: an LM741 can stop a run with RELTOL at 1e-4.** "Op-amps, ideal and LM741" ends at 75.7 ps with "Time step too small" where RELTOL is 1e-4 or less. The circuit that National publishes for the LM741 is unstable in steps of some picoseconds, and such a tolerance takes them at the start. ngspice-47 gets through at 1e-4 and stops at 1e-5. An LM741 that only follows its input runs at all of them. Until it is fixed: leave RELTOL at 2e-4 or more.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
