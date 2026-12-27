# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- **circuit_simulator: small parts on the schematic can't be clicked or tapped.** A press within 12 pixels of a pin takes the pin, so a part that is drawn that small can't be selected, and a button can't be pressed. To see it, open "Reference computer", press Fit and click STEP. It is worst on a phone, where Fit draws every part small. Until it is fixed: zoom in first.

## Fixed by Phase 8 of circuit_simulator

These are gone once steps 8.1 to 8.7 are in the repo. This section can then be deleted.

- **A gate that runs as Switches by itself can stop the simulation.** In "Clock module and an adding machine", nine gates inside the clock module do it, such as U3. A gate in a block of your own can do it too. Until then: reload the page, and set the gate back to Gate level if it is still at Switches.
- **No other circuit opens.** This happens in "Reference computer with a fault" once the debugger is closed and the breadboard is shown. Until then: reload the page.
- **"The circuit's equations have no unique solution", where they have one.** This happens in "Transistors and gate level, side by side" with X1 at Gate level or X8 at Transistors, and in a row of 74LS chips with a capacitor on each net. Until then: set the part back and press Run.
- "Measure it" ends with the same message for ten of the 74LS chips, such as the 74LS00.
- A DC sweep of the supply in "555 timer: an oscillator" stops before its end.
- The I–V curves of the 1N4733A and the red 3 mm LED end in an error.
- A capacitor can show a few µA that do not flow, once an inductor in the same circuit has a voltage across it.
- The panels of a battery and a push button call their first end the anode.
- A file that asks for a huge number of sweep points ends in an error.
- In Safari, the time's settings don't open with a mouse while a circuit runs, and the columns beside the scope and in the gate measurements move by 2 to 4 pixels.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
