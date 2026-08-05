# Contributing to lhre-hardware

This guide explains how to work in this repository. Read it before opening your first PR.

---

## Branch naming

All branches use the board ID (lowercase, hyphenated) as the prefix.

| Type | Pattern | Examples |
|------|---------|---------|
| New design / revision | `feature/<board-id>-<description>` | `feature/hvc-rev-b-precharge` · `feature/bmb-rev-a-layout` · `feature/wheel-speed-rev-a-filtering` |
| Bug fix | `fix/<board-id>-<description>` | `fix/discharge-rev-a-silkscreen-labels` |
| Library part | `lib/<description>` | `lib/add-tcan1462` · `lib/add-conn-molex-microfit` |
| Documentation | `docs/<description>` | `docs/add-review-checklist` |
| Fabrication release | `release/<board-id>-<rev>-<fab>` | `release/hvc-rev-b-fab1` |

Keep descriptions short and lowercase with hyphens. No spaces.

---

## PR workflow

### 1. Open a GitHub Issue first

Use one of the issue templates:
- **Board change** — new design or revision
- **Library part** — adding a symbol, footprint, or 3D model
- **Fabrication release** — releasing a board for ordering

Every issue should explain *why* the change is needed, not just *what* will change.

### 2. Create a branch

```bash
git checkout main
git pull
git checkout -b feature/hvc-rev-b-precharge
```

### 3. Open a Draft PR early

As soon as you have a preliminary schematic or a description of your approach, open a **Draft PR** and link it to your issue. Draft PRs cannot be merged, but they let teammates give early feedback on architecture before you sink hours into layout.

### 4. Add library parts through separate `lib/` PRs

If your board design needs a new symbol or footprint that does not yet exist in `libraries/`, create a separate `lib/` PR for it. Library PRs must be reviewed against the checklist in [docs/library-rules.md](docs/library-rules.md) and merged before the board PR references them.

### 5. Schematic review

When the schematic is ready for review, mark the PR ready for review and add the `review:schematic` label. At least one reviewer must approve the schematic before layout begins. See [docs/review-process.md](docs/review-process.md) for the full checklist.

### 6. Layout review

After layout is complete, add the `review:layout` label. The reviewer checks footprints, routing, silkscreen, DRC, and mechanical fit.

### 7. Merge to `main`

After all review stages are approved and conversations are resolved, merge the PR. `main` represents the latest reviewed, buildable hardware source.

### 8. Tag a release only when ordering boards

Merging to `main` does not mean the board is ready to order. When you are ready to fabricate:

1. Create a release branch: `release/hvc-rev-b-fab1`
2. Generate fabrication outputs locally (Gerbers, drill, BOM, assembly, PnP)
3. Open a release PR and complete the fabrication release checklist
4. After approval, merge and create a **Git tag**: `hvc-rev-b-fab1`
5. Create a **GitHub Release** from the tag and attach the fabrication ZIP, BOM, assembly PDF, and release notes

See [docs/release-process.md](docs/release-process.md) for full instructions.

---

## Review requirements

| Board category | Minimum reviewers |
|----------------|-------------------|
| Normal boards (PDU, VCU, BEVO, WheelSpeed) | 1 |
| HV / safety-critical boards (HVC, BatteryManagementBoard, DischargeBoard, SenseBoard, Inverter) | **2** (board owner + independent reviewer) |

### What does not belong in a PR

- Gerbers, drill files
- Exported BOM CSVs
- Schematic or PCB PDFs
- 3D renders
- Manufacturing ZIPs

These are generated outputs. They go in the GitHub Release, not the repository. CI generates them automatically for reviewer download during the review stage; they do not need to be committed.

---

## Labels

| Label | Meaning |
|-------|---------|
| `board:hvc` | High Voltage Controller |
| `board:bmb` | Battery Management Board |
| `board:discharge` | Discharge Board |
| `board:sense` | Sense Board |
| `board:pdu` | Power Distribution Unit |
| `board:vcu` | Vehicle Control Unit |
| `board:bevo` | BEVO |
| `board:wheel-speed` | Wheel Speed Board |
| `board:inverter` | Inverter |
| `type:new-design` | New board |
| `type:revision` | Revision to existing board |
| `type:bug` | Bug fix |
| `type:library` | Library addition or change |
| `review:schematic` | Schematic review stage |
| `review:layout` | Layout review stage |
| `review:release` | Fabrication release review |
| `priority:high` | High priority |
