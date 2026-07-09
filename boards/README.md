# boards/

Each subfolder holds one KiCad PCB project. Folder names use **PascalCase**. The short lowercase **board ID** is used in branches, release tags, labels, and documentation fields.

---

## Board index

| Folder | Board ID | Full Name | Subsystem | Status |
|--------|----------|-----------|-----------|--------|
| [HighVoltageController](HighVoltageController/) | `hvc` | High Voltage Controller | Power | Planned |
| [BatteryManagementBoard](BatteryManagementBoard/) | `bmb` | Battery Management Board | Power | Planned |
| [DischargeBoard](DischargeBoard/) | `discharge` | Discharge Board | Power | Planned |
| [SenseBoard](SenseBoard/) | `sense` | Sense Board | Power | Planned |
| [PowerDistributionUnit](PowerDistributionUnit/) | `pdu` | Power Distribution Unit | Controls | Planned |
| [VehicleControlUnit](VehicleControlUnit/) | `vcu` | Vehicle Control Unit | Controls | Planned |
| [BEVO](BEVO/) | `bevo` | BEVO | Controls | Planned |
| [WheelSpeedBoard](WheelSpeedBoard/) | `wheel-speed` | Wheel Speed Board | DAQ | Planned |
| [Inverter](Inverter/) | `inverter` | Inverter | Power | Planned |

Update the **Status** column as a board progresses through its lifecycle:

| Status | Meaning |
|--------|---------|
| `Planned` | Folder scaffolded, no KiCad project yet |
| `In Progress` | Active design on a branch |
| `Schematic Review` | Schematic PR open for review |
| `Layout` | Schematic approved; layout in progress |
| `Layout Review` | Layout PR open for review |
| `Released` | At least one fabrication tag exists |
| `Deprecated` | Board is no longer in use |

---

## Per-board folder layout

```
boards/<BoardName>/
├── <BoardName>.kicad_pro    # KiCad project file
├── <BoardName>.kicad_sch    # Top-level schematic
├── <BoardName>.kicad_pcb    # PCB layout
├── README.md                # Board overview, interfaces, revision history
├── BOARD_STATUS.md          # Current status, owner, active branch
└── CHANGELOG.md             # Revision notes
```

Do not commit generated outputs (Gerbers, PDFs, BOMs, renders) to this folder.

---

## Adding a new board

1. Open a GitHub Issue using the **Board change** template.
2. Copy `templates/board-template/` to `boards/<NewBoardName>/` and fill in the README, BOARD_STATUS.md, and CHANGELOG.md.
3. Create a branch: `git checkout -b feature/<board-id>-rev-a`.
4. Open a Draft PR immediately.
5. Add your KiCad project files once the design begins.
6. Progress through schematic → layout → release review gates (see [docs/review-process.md](../docs/review-process.md)).
