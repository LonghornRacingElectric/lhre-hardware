# boards/

Each subdirectory holds one KiCad board project.

## Naming convention

Use short, lowercase, hyphen-separated identifiers that match the board's role:

```
boards/
├── hvc/           # High-voltage controller
├── bmb/           # Battery monitoring board
├── discharge/     # Active discharge board
├── daq/           # Data acquisition board
└── <board-name>/
```

## Per-board directory layout

```
boards/<board-name>/
├── <name>.kicad_pro    # KiCad project file
├── <name>.kicad_sch    # Schematic
├── <name>.kicad_pcb    # PCB layout
└── README.md           # Board purpose, interfaces, revision history
```

## Board README template

Each board directory should contain a `README.md` with at minimum:

```markdown
# <Board Name>

## Purpose
One-sentence description.

## Interfaces
| Connector | Pinout | Mating PN |
|-----------|--------|-----------|
| J1        | ...    | ...       |

## Voltage domains
| Rail | Source | Voltage | Max current |
|------|--------|---------|-------------|
| ...  | ...    | ...     | ...         |

## Revision history
| Revision | Fab tag              | Notes            |
|----------|----------------------|------------------|
| Rev 1    | <board>-r1.0-fab1    | Initial release  |
```

## Creating a new board

1. Open a GitHub Issue using the **New board design** template.
2. Create a branch: `git checkout -b <board-name>-r1`.
3. Create the directory `boards/<board-name>/` and add your KiCad project.
4. Open a Draft PR immediately so teammates can review early.
5. Progress through the schematic → layout → release review gates.
6. Tag the release as `<board-name>-r<major>.<minor>-fab<n>` and attach the fabrication package.
