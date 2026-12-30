# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- circuit_simulator: a 555, an op-amp or a motor driver without a supply can still give current, where something else on its supply rail leads to ground, as a pull-up resistor with a button does. The warning that it has no supply comes all the same. To see it, open the example 74-series chips on a breadboard and delete PS1: U1 gives 56 mA out of its supply pin. An LM741 that follows 1 V lifts such a rail to 1.8 V. The reason: the models of these chips hold only with a supply, so a chip without one is left out of the simulation, but that asks only for a path to ground at its supply pins, not for a source (Unwired.js, #lacking). A way around it: give the rail its supply.
- circuit_simulator: Make block can give the pins of the new block the wrong direction, so that they are on the wrong side: an output of a block or a gate inside it can become an input at the left, and an input an output at the right. The circuit runs the same. Of 493 pins of blocks that were made of two neighbours in the examples, 180 came out so. In a block that is made inside another one the supply and the ground come from ports, and these pins become inputs or outputs too, so nothing warns when a block of transistors that is made there has no supply. To see it, select X1 and X2 in the example Half adder of NAND gates and press Make block: PIN2, on which X1 has its output, is an input. The reason: power symbols, sources, grounds and the pins of transistors, op-amps and timers are asked which way a net goes, and ports and the pins of blocks and gates are not, so the side decides at which the net leaves the selection (Blocks.js, #describe_cut). A way around it: set the direction of the port in the new block.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
