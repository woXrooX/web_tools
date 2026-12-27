# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- **circuit_simulator: small parts on the schematic can't be clicked or tapped.** A press within 12 pixels of a pin takes the pin, so a part that is drawn that small can't be selected, and a button can't be pressed. To see it, open "Reference computer", press Fit and click STEP. It is worst on a phone, where Fit draws every part small. Until it is fixed: zoom in first.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
