# KiCad Onboarding

This guide walks through setting up KiCad and this repository for a new LHRE team member.

---

## 1. Install the team-approved KiCad version

Use **KiCad 8** (or the version specified in the current season's setup guide). Do not use older versions; KiCad file formats are not fully backward-compatible.

Download from [https://www.kicad.org/download/](https://www.kicad.org/download/).

---

## 2. Clone the repository

```bash
git clone https://github.com/LonghornRacingElectric/lhre-hardware.git
cd lhre-hardware
```

---

## 3. Configure the LHRE library path in KiCad

Open KiCad. Go to **Preferences → Configure Paths** and add:

| Name | Path |
|------|------|
| `LHRE_LIB` | `/absolute/path/to/lhre-hardware/libraries` |

Use the actual path on your machine (e.g., `/Users/yourname/dev/lhre-hardware/libraries` or `C:\Users\yourname\dev\lhre-hardware\libraries`).

---

## 4. Add the LHRE symbol and footprint libraries

**Symbol libraries:** Go to **Preferences → Manage Symbol Libraries → Global Libraries** and add each `.kicad_sym` file from `libraries/symbols/`.

**Footprint libraries:** Go to **Preferences → Manage Footprint Libraries → Global Libraries** and add each `.pretty` folder from `libraries/footprints/`.

---

## 5. Open a board

Navigate to `boards/<BoardName>/` and open the `.kicad_pro` project file in KiCad.

---

## 6. Verify libraries load correctly

Open the schematic. If you see symbols with a "missing library" warning triangle, the `LHRE_LIB` path is not set correctly. Re-check **Preferences → Configure Paths**.

---

## 7. Edit the schematic

Work in the KiCad Schematic Editor. Run **Tools → Electrical Rules Checker** before committing. All ERC errors must be resolved or individually documented with a comment.

---

## 8. Run ERC

1. In Schematic Editor: **Inspect → Electrical Rules Checker → Run ERC**
2. Review every error and warning
3. Fix real errors; for intentional exceptions (e.g., unconnected power flags), add a "No Connect" marker or an ERC exception with a justification

---

## 9. Update PCB from schematic

After finishing the schematic:

1. Open the PCB Editor
2. Go to **Tools → Update PCB from Schematic** (or press `F8`)
3. Review the changes and apply

---

## 10. Route the layout

Follow the layout guidelines in [review-process.md](review-process.md). Key points:

- Run DRC frequently while routing (**Inspect → Design Rules Checker**)
- Keep HV traces away from LV signals
- Follow creepage/clearance rules for the board's voltage domain

---

## 11. Run DRC

1. In PCB Editor: **Inspect → Design Rules Checker → Run DRC**
2. All violations must be resolved or individually documented

---

## 12. Add a library part through a PR

If you need a part that does not exist in `libraries/`:

1. Open an issue using the **Library part** template
2. Create a `lib/` branch
3. Add the symbol and footprint, verify against the datasheet
4. Open a PR and follow [docs/library-rules.md](library-rules.md)
5. After the library PR is merged, update your board's schematic to use the new part
