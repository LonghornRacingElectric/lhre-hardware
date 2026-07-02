# lhre-hardware

KiCad hardware repository for [Longhorn Racing Electric (LHRE)](https://www.longhornracingelectric.com/), UT Austin's FSAE EV team.

---

## Repository structure

```
lhre-hardware/
├── boards/               # One sub-folder per board (e.g. boards/hvc/, boards/bmb/)
│   └── <board-name>/
│       ├── <name>.kicad_pro
│       ├── <name>.kicad_sch
│       ├── <name>.kicad_pcb
│       └── README.md    # Board-level notes, interfaces, revision history
├── libraries/            # Shared KiCad libraries
│   ├── symbols/          # .kicad_sym files
│   ├── footprints/       # .pretty directories
│   └── 3dmodels/         # .step / .wrl files
└── .github/
    ├── CODEOWNERS
    ├── PULL_REQUEST_TEMPLATE.md
    ├── ISSUE_TEMPLATE/
    └── workflows/
        └── kicad-ci.yml
```

---

## The golden rule

> **No board gets ordered from a local unreviewed copy of KiCad.**
> Fabrication must come from a **tagged GitHub release**.

---

## Recommended workflow

### 1. Open a GitHub Issue first

Every new board, major revision, or bug fix starts as an issue. Use the provided issue templates. Include:

- Purpose / requirements
- Interfaces and connector pinout
- Voltage domains and current limits
- Rules impact
- Known risks
- Target revision / competition deadline
- Test plan

Apply the appropriate labels (see below).

---

### 2. Branch naming

Create a branch per board change:

```
hvc-r4
bmb-open-wire-fix
discharge-r2-layout
sense-board-connector-update
```

Direct pushes to `main` are blocked. `main` always contains the latest reviewed, buildable hardware source.

---

### 3. Use draft PRs early

Open a **Draft PR** as soon as meaningful work begins so teammates can comment on architecture and catch mistakes before layout is sunk.

```
Issue opened
   ↓
Draft PR: requirements + preliminary schematic
   ↓
Schematic review approved
   ↓
Layout completed
   ↓
Layout / DFM review approved
   ↓
Release PR approved
   ↓
Fabrication package released and tagged
```

---

## Review gates

### Schematic review

Required before starting serious layout.

| Check | Notes |
|-------|-------|
| Requirements met | |
| Connector pinouts match harness docs | |
| Voltage / current ratings correct | |
| Protection: fusing, reverse polarity, TVS, isolation, pull states | |
| Fault behavior is safe | |
| Signal/power grounds are intentional | |
| MCU pins, boot pins, debug, CAN termination, power sequencing | |
| Test points exist | |
| Components have approved part numbers and alternates | |
| ERC clean or every exception documented | |

**HV / safety-critical boards (HVC, discharge, charger, shutdown) require two reviewers:**
1. Board / domain owner
2. Independent reviewer (another lead or systems person)

---

### Layout review

Required before generating Gerbers.

| Check | Notes |
|-------|-------|
| Footprints match manufacturer dimensions | |
| Connector orientation and labeling correct | |
| Mounting holes, enclosure clearances, harness bend clearance | |
| Creepage/clearance appropriate for voltage domain | |
| High-current trace widths, copper weight, vias, thermal paths justified | |
| Sensitive analog, CAN, isoSPI, gate-drive, switching loops routed intentionally | |
| Return paths clear | |
| Silkscreen: board name, revision, connector labels, polarity, test points, warnings | |
| DRC clean or exceptions documented | |
| 3D view / mechanical fit reviewed | |

For safety-critical boards, one reviewer must specifically review **physical implementation**.

---

### Release review

Required before ordering. The PR must include:

- Final schematic PDF
- PCB PDF or board screenshots
- BOM with manufacturer part numbers
- Assembly drawing
- Pick-and-place file (if applicable)
- Gerbers and drill files
- Fabrication notes / stackup
- DRC and ERC results
- Revision notes
- Test and bring-up plan
- Link to the original issue and prior revision

**Tag releases as:**

```
hvc-r4.0-fab1
bmb-r3.1-fab1
daq-r2.0-fab2
```

Attach the manufacturing ZIP, BOM, assembly PDF, and release notes to the GitHub Release. Do not rely only on CI artifacts — those have retention limits.

---

## Labels

Create the following labels in the repository settings:

| Label | Color | Description |
|-------|-------|-------------|
| `board:hvc` | `#e11d48` | High-voltage controller |
| `board:bmb` | `#dc2626` | Battery monitoring board |
| `board:daq` | `#2563eb` | Data acquisition |
| `board:discharge` | `#9333ea` | Discharge board |
| `type:new-design` | `#16a34a` | New board design |
| `type:revision` | `#ca8a04` | Revision to existing board |
| `type:bug` | `#dc2626` | Bug fix |
| `review:schematic` | `#0ea5e9` | Schematic review stage |
| `review:layout` | `#8b5cf6` | Layout review stage |
| `review:release` | `#f97316` | Release / fabrication review |
| `priority:high` | `#ef4444` | High priority |

---

## Branch protection (apply in repository Settings → Branches)

Protect `main` with:

- Require pull request before merging
- Require **1 approval** for normal boards
- Require **2 approvals** for HV / safety-critical boards
- Dismiss approvals when new commits are pushed
- Require conversation resolution before merging
- Require status checks to pass (`KiCad CI`)
- Block force pushes
- Block direct pushes

---

## CI / automation

Every PR that touches `boards/` or `libraries/` automatically runs `.github/workflows/kicad-ci.yml`, which:

1. Runs ERC on every schematic
2. Exports schematic PDF
3. Exports BOM CSV
4. Runs DRC on every PCB
5. Exports PCB PDF
6. Exports Gerbers and drill files
7. Exports pick-and-place CSV
8. Renders a 3D PNG

All outputs are uploaded as PR artifacts (retained 90 days) so reviewers do not need to open KiCad.