# PDU — vbat-signal-routing checkpoint

Packaged 2026-09-12 from `vbat-signal-routing-trial` on host `Victoria`
(`C:\Users\sebza\Documents\PDU-Astra-20260911\vbat-signal-routing-trial`).

This is the furthest-along state of the board. It is **one milestone newer** than
`pdu-mcu-routing-checkpoint.zip` (219 opens), which was the last thing published to the wiki.

**ENGINEERING DRAFT — NOT FOR FABRICATION.** Routing is incomplete.

## State

- 193 x 133 mm, four layers, **538 components, all top-side**
- 5008 track segments, 988 vias
- 24 V nominal / 28 V maximum battery
- KiCad 10.0.0; DRC/ERC run natively on the host at 2026-09-12 02:08

### Native DRC — `evidence/vbat-signal-routing-drc.json`

| Result | Count |
|---|---|
| Unconnected items | **145** |
| Schematic parity | **0** |
| Shorts / clearance / thermal / drill / courtyard | **0** |
| Dangling tracks | 67 |
| Silk over copper | 25 |
| Silk overlap | 18 |
| **Total violations** | **110** |

### Native ERC — `evidence/vbat-signal-routing-erc.json`

10 violations, all `endpoint_off_grid`, all inherited from the original source schematic.

## What changed since the 219-open checkpoint

- **Logic/signal batch 3** routed: 951 segments and 145 vias accepted.
  `BANK_DIAG_EN` and `Net-(IC6-FAULT)` were rejected for conflicts with existing copper.
- **New C111, 100 nF, on VBAT.** ST AN5093 p.8 recommends a 100 nF on VBAT when it is
  tied to VDD, and the MCU sheet notes already required a bulk cap parallel to the pin 100
  decoupling. C111 sits at (47.6, 102.8, 180); bulk C1 (4.7 uF) moved to (46.8, 99.0, 180)
  beside C6 at pin 100. Same stocked 0603 SKU as existing parts (C14663).
  Component count went 537 -> 538. Routing plan in `evidence/vbat-routing-plan.json`.

## Read this before copying files around

`mcu.kicad_sch` in this archive is the **corrected** serialization. Appending the new C111
nodes at the end of the file made KiCad 10 silently drop C111 from the exported netlist —
local s-expression parsers still saw it, and ERC did not catch the absence; only the native
DRC caught it as an extra footprint. The nodes were moved to sit immediately after the
`lib_symbols` block, which fixes it. Parity is now 0, and `evidence/vbat-netlist.xml`
confirms C111 with both pins and the correct tstamp.

Any future copy must source `mcu.kicad_sch` from **this** tree, never from
`vbat-placement-v2-trial`, which still contains the old ignored tail symbol.

## Known-incomplete work

Ordinary and logic rails, moved control nets, output TVS and voltage feeds, two fused-input
zone islands, six ground islands, E-Meter CAN pair impedance geometry (currently .23/.22
against critical .16/.4), termination links, dangling copper and silkscreen cleanup, final
ERC/DRC qualification, native 3D and clips.

A weighted router batch 4 was still running against this board when this archive was cut;
its output is not included here.

## Layout

```
vbat-signal-routing-trial/   full KiCad project: board, 24 schematic sheets, project files
libraries/                   local symbol/footprint/3D libraries — keep alongside the project
evidence/                    native DRC, ERC, netlist XML, routing plan and pad extract
docs/CURRENT-ROUTING-STATE.md   full resume notes
```

`UNSYNCHRONIZED-thermal-layout.kicad_pcb` is an older thermal study kept for reference. It is
not synchronized with the current schematic — do not open it expecting the current board.
