# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

- **circuit_simulator: a 555 timer that takes many minutes for a cycle can stand still.** To see it, open "555 flasher on a breadboard", set R2 to 1 MΩ and C1 to 470 µF, and let "Run in time" go from 0 to 600 s with 1000 points: at 522 s the output changes some ten times within microseconds, and then C1 stays at 3.33 V, the timer's threshold. Cycles of up to 7 minutes at 5 V, and of 2 minutes at 12 V, ran as they should. It is in the circuit that Texas Instruments publishes for the TLC555: a voltage that passes so slowly can come to rest on the threshold, and ngspice-47 shows the same. Until it is fixed: use shorter cycles, or divide a faster timer down with a counter.
- **circuit_simulator: a 555 timer often stops a run where its supply has a resistance or a limit and nothing is across it.** To see it, open "555 flasher on a breadboard", delete PS1 and put a CR2032 in its place: within two seconds the run ends with "Time step too small". So it does with PS1 as it was, set to 13 V, and R2 at 10 kΩ. At an edge both transistors of the timer's output conduct for a moment. The resistance of a battery, or the supply's limit of 100 mA, lets the voltage fall then, and nothing in the circuit holds it. Until it is fixed: put 100 nF across the supply, which the TLC555's datasheet asks for as well, or set a bench supply's limit to 200 mA. Of 60 timers at 4.5 to 15 V behind 0.1 to 10 Ω, 53 stopped, and of 60 at 11 to 15 V on a limit of 100 mA, 41; with either way around none did.
- **circuit_simulator: a wired gate that gets another number of inputs can join wires.** To see it, place an AND gate, set Inputs to 4, draw a wire six squares straight out from each input with a net label at its end, and set Inputs to 2: input B is then on the nets of B and C. So it is from 5 inputs to 3 and from 8 to 4. From 3 to 2 it is not, nor to more inputs with such wires. The pins that stay move to where others were, and there the wires of those still end, or their own wires meet. Until it is fixed: look at the wires after the change, and where two have met, undo it and place a new gate.

## Not tested yet

- circuit_simulator and SVGs on a real iPad, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- circuit_simulator and SVGs in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- The other tools in depth. On 2026-12-27 each was opened in Chrome at three window sizes, without an error, and no more than that.
