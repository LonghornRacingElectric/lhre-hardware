# Repository Guide

This document explains the rules and conventions that keep the `lhre-hardware` repository consistent and useful over multiple team generations.

---

## Folder naming

Board folders use **PascalCase** (e.g., `HighVoltageController`, `WheelSpeedBoard`). No spaces, no hyphens, no underscores in folder names.

Each board also has a short lowercase **board ID** used in branches, release tags, labels, and documentation. Board IDs use hyphens if multi-word (e.g., `wheel-speed`).

| Folder | Board ID |
|--------|----------|
| `HighVoltageController` | `hvc` |
| `BatteryManagementBoard` | `bmb` |
| `DischargeBoard` | `discharge` |
| `SenseBoard` | `sense` |
| `PowerDistributionUnit` | `pdu` |
| `VehicleControlUnit` | `vcu` |
| `BEVO` | `bevo` |
| `WheelSpeedBoard` | `wheel-speed` |
| `Inverter` | `inverter` |

---

## What `main` means

`main` is the latest reviewed, buildable hardware source. It contains:

- KiCad project source files (`.kicad_pro`, `.kicad_sch`, `.kicad_pcb`)
- Documentation and board status files
- Shared library source files

`main` does **not** guarantee fabrication-readiness. A board may be merged to `main` after schematic review while layout is still in progress. Only a tagged release is an official fabrication snapshot.

---

## Tags and releases

Use Git tags to mark fabrication events. The tag format is:

```
<board-id>-rev-<letter>-fab<n>
```

Examples:

```
hvc-rev-a-fab1
hvc-rev-b-fab1
bmb-rev-a-fab1
wheel-speed-rev-a-fab1
inverter-rev-a-fab1
```

- `rev-a`, `rev-b`, etc. identify the hardware revision
- `fab1`, `fab2`, etc. identify the fabrication iteration within that revision (e.g., a re-spin for assembly errors)

A tag freezes the exact repo state at the time of ordering. The corresponding **GitHub Release** holds the fabrication outputs.

---

## What gets committed

| Committed | Not committed |
|-----------|--------------|
| KiCad source files (`.kicad_pro`, `.kicad_sch`, `.kicad_pcb`) | Gerbers and drill files |
| Symbol libraries (`.kicad_sym`) | Exported BOM CSVs |
| Footprint libraries (`.kicad_mod` inside `.pretty`) | Schematic PDFs |
| 3D models (`.step`, `.wrl`) | PCB PDFs |
| Documentation (`README.md`, `CHANGELOG.md`, etc.) | 3D renders |
| Board status files (`BOARD_STATUS.md`) | Manufacturing ZIPs |

Generated outputs go in the **GitHub Release**, not the repository. CI generates them automatically for reviewer download during PRs.

---

## No subsystem subfolders under `boards/`

All board folders sit directly under `boards/`. Do not create `boards/power/hvc/` or similar nested structures. Subsystem grouping is tracked in documentation (the board index table), not in the file system.
