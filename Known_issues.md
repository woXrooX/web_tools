# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- **circuit_simulator: a 555 timer that takes many minutes for a cycle can stand still.** To see it, open "555 flasher on a breadboard", set R2 to 1 MΩ and C1 to 470 µF, and let "Run in time" go from 0 to 600 s with 1000 points: at 522 s the output changes some ten times within microseconds, and then C1 stays at 3.33 V, the timer's threshold. Cycles of up to 7 minutes at 5 V, and of 2 minutes at 12 V, ran as they should. It is in the circuit that Texas Instruments publishes for the TLC555: a voltage that passes so slowly can come to rest on the threshold, and ngspice-47 shows the same. Until it is fixed: use shorter cycles, or divide a faster timer down with a counter.
- **circuit_simulator: a 555 timer at 11 V or more often stops a run where its supply is limited to 100 mA.** To see it, open "555 flasher on a breadboard" and set PS1 to 13 V and R2 to 10 kΩ: within some seconds the run ends with "Time step too small". At an edge both transistors of the timer's output conduct for a moment, the current reaches the supply's limit, and nothing in the circuit holds the voltage then. Until it is fixed: put 100 nF across the supply, which the TLC555's datasheet asks for as well, or set the limit to 200 mA. Of 175 such timers at 11 to 15 V, 100 stopped as they were and none with either.
- **circuit_simulator: a run can stop where RELTOL is 1e-5 or less.** At 1e-6 "CMOS inverter and NAND gate" ends at 500 µs and "Transistors and gate level, side by side" at 135.6 ns, both with "Time step too small", and some integrators of an LM741 with 0.1 µF or more stop as well. The last digits that a computer keeps of a charge are then more than the tolerance allows. For the two examples the charge of a junction near 0 V would have to be computed in another way (in Devices.js, with expm1 and log1p), which changes the last digits of every result. Until it is fixed: leave RELTOL at 1e-4 or more, which is ten times stricter than SPICE's default.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
