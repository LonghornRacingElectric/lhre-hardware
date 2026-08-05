# lhre-hardware

KiCad PCB hardware repository for [Longhorn Racing Electric (LHRE)](https://www.longhornracingelectric.com/), UT Austin's FSAE EV team.

This is the central source of truth for LHRE PCB designs, shared KiCad libraries, design documentation, review records, and fabrication release history.

---

## Core rules

| Rule | Why |
|------|-----|
| **No direct commits to `main`** | All changes go through a pull request and at least one review. |
| **`main` = reviewed source, not necessarily fab-ready** | Reviewed and merged does not mean ordered. Only a tagged GitHub Release is the official fabrication output. |
| **Only tagged GitHub Releases are official fabrication packages** | A tag freezes the exact commit. The Release holds the Gerbers, BOM, and assembly files. Never order from a local export or a random ZIP. |
| **Do not commit generated outputs** | Gerbers, drill files, PDFs, BOMs, renders, and ZIPs do not belong in the repository. They go in the GitHub Release attached to a tag. |
| **Use the central LHRE KiCad libraries** | Do not use personal or global KiCad libraries. All symbols, footprints, and 3D models shared between boards live under `libraries/`. |

---

## Repository structure

```
lhre-hardware/
├── README.md
├── CONTRIBUTING.md
├── boards/                          # One subfolder per board (PascalCase)
│   ├── README.md                    # Board index
│   ├── HighVoltageController/
│   ├── BatteryManagementBoard/
│   ├── PowerDistributionUnit/
│   ├── DischargeBoard/
│   ├── UprightSensorModule/
│   ├── BEVO/
│   ├── DriverUserInterface/
│   ├── VehicleControlUnit/
│   └── Inverter/
├── libraries/                       # Shared KiCad libraries
│   ├── symbols/                     # .kicad_sym symbol libraries
│   ├── footprints/                  # .pretty footprint libraries
│   └── 3dmodels/                    # .step / .wrl 3D models
├── docs/                            # Reference documentation
│   ├── repository-guide.md
│   ├── review-process.md
│   ├── library-rules.md
│   ├── release-process.md
│   ├── kicad-onboarding.md
│   └── common-mistakes.md
├── templates/
│   └── board-template/              # Copy this when creating a new board
└── .github/
    ├── CODEOWNERS
    ├── pull_request_template.md
    ├── ISSUE_TEMPLATE/
    └── workflows/
        └── kicad-ci.yml
```

### Board folder naming

- Folder names use **PascalCase** (e.g., `HighVoltageController`).
- Each board also has a short lowercase **board ID** used in branches, tags, labels, and documentation fields.

| Folder | Board ID |
|--------|----------|
| `HighVoltageController` | `hvc` |
| `BatteryManagementBoard` | `bmb` |
| `PowerDistributionUnit` | `pdu` |
| `DischargeBoard` | `discharge` |
| `UprightSensorModule` | `usm` |
| `BEVO` | `bevo` |
| `DriverUserInterface` | `dui` |
| `VehicleControlUnit` | `vcu` |
| `Inverter` | `inverter` |

---

## Quick workflow summary

```
1. Open a GitHub Issue describing the change
2. Create a branch  →  feature/hvc-rev-b-precharge
3. Open a Draft PR immediately (so teammates can see the work)
4. Schematic review approved
5. Layout completed
6. Layout / DFM review approved
7. PR merged to main
8. When ordering boards → create a release tag (e.g. hvc-rev-b-fab1)
                          and attach the fabrication package to the GitHub Release
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for branch naming, PR workflow, and review requirements.
See [docs/](docs/) for detailed guides on the review process, library rules, release process, and onboarding.

---

## CI

Every PR touching `boards/` or `libraries/` runs `.github/workflows/kicad-ci.yml`.
When KiCad project files are present, the workflow runs ERC, DRC, and exports schematics, BOMs, PCB PDFs, Gerbers, PnP, and 3D renders as PR artifacts (retained 90 days) so reviewers never need to open KiCad locally.

---

## Branch protection

Configure these settings in **Settings → Branches → main**:

- Require pull request before merging
- Require **1 approval** for normal boards
- Require **2 approvals** for HV / safety-critical boards (HVC, Discharge)
- Dismiss stale approvals when new commits are pushed
- Require conversation resolution before merging
- Require status checks to pass (`KiCad CI`)
- Block force pushes
- Block direct pushes