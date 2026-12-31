# Known issues

What we know to be wrong in web_tools and have not fixed yet, for all tools in one list.

- Found a fault that you don't fix in the same change? Add it under "Open": the tool, what happens, how to see it and a way around it.
- Fixed one? Delete it here in the same change.
- What a tool leaves out on purpose, and how exact its results are, is not here. It is in that tool's protocol block (see [AGENTS.md](AGENTS.md)).

## Open

### circuit_simulator

- A circuit with a 2N7000, BS170 or BS250 does not run at 278 °C or more, though a temperature can be up to 400 °C. To see it, open the example CMOS inverter and NAND gate and set Temperature to 280 °C in the time's settings: "The circuit's equations have no unique solution: a node's voltage is not defined by anything connected to it." The reason: at 277.6 °C a potential in the model falls to 0, and its equations end there (Devices.js, Mosfet). A way around it: 277 °C at most. The datasheets end at 150 °C.
- On the breadboard, the dashed line to a part that lies beside the board can run on a jumper for a part of its way. To see it, take an empty circuit with a TLC555 and a capacitor, one end of it wired to CONT. On a BusBoard BB830 put the chip's pin 1 into e13, leave the capacitor beside the board and lay a jumper from g13 to c17: the capacitor's line goes up on the jumper. The reason: these lines are laid without asking where the jumpers run (Tray.js). A way around it: put the part on the board too.

## Not tested yet

- Every tool on a real iPad or iPhone, with a finger or an Apple Pencil. Touch was only emulated in Chrome.
- Every tool in Safari itself. Only its engine was tried, on Linux.
- circuit_simulator in Firefox.
- circuit_simulator with VoiceOver, TalkBack, NVDA or JAWS. What it says aloud was tried with Orca 46.1, a screen reader on Linux, in Chrome.
- circuit_simulator's print on a real printer. Its pages were looked at as PDF, from Chrome and from Safari's engine.
- Printer_Test with a real printer. Its USB connection was only imitated.
