# libraries/

Shared KiCad libraries used across all LHRE boards.

**Always use the central LHRE libraries.** Do not use personal KiCad libraries or libraries from your global KiCad installation. Using personal libraries means your board cannot be opened or reviewed by teammates.

---

## Structure

```
libraries/
├── symbols/                      # KiCad symbol libraries (.kicad_sym)
│   ├── lhre_connectors.kicad_sym
│   ├── lhre_ics.kicad_sym
│   ├── lhre_power.kicad_sym
│   ├── lhre_sensors.kicad_sym
│   ├── lhre_mechanical.kicad_sym
│   └── lhre_testpoints.kicad_sym
├── footprints/                   # KiCad footprint libraries (.pretty directories)
│   ├── lhre_connectors.pretty/
│   ├── lhre_ics.pretty/
│   ├── lhre_passives.pretty/
│   ├── lhre_power.pretty/
│   └── lhre_mechanical.pretty/
└── 3dmodels/                     # 3D model files (.step, .wrl)
    ├── connectors/
    ├── ics/
    ├── mechanical/
    └── misc/
```

---

## Using the libraries in a KiCad project

Set a KiCad path substitution variable `LHRE_LIB` that points to the `libraries/` directory inside your local clone of this repository.

In KiCad: **Preferences → Configure Paths → Add**

| Name | Path |
|------|------|
| `LHRE_LIB` | `/path/to/lhre-hardware/libraries` |

Then add symbol libraries and footprint libraries through **Preferences → Manage Symbol Libraries** and **Preferences → Manage Footprint Libraries**, using `${LHRE_LIB}/symbols/lhre_connectors.kicad_sym` etc.

See [docs/kicad-onboarding.md](../docs/kicad-onboarding.md) for step-by-step setup.

---

## Adding a new part

1. Open an issue using the **Library part** template.
2. Create a branch: `lib/add-<part-description>` (e.g. `lib/add-tcan1462`).
3. Add the symbol to `symbols/`, the footprint to `footprints/`, and the 3D model (if available) to `3dmodels/`.
4. Verify symbol and footprint against the manufacturer datasheet — do not blindly trust SnapEDA, Ultra Librarian, or vendor imports.
5. Open a PR and follow the checklist in [docs/library-rules.md](../docs/library-rules.md).
6. Get approval from `@LonghornRacingElectric/electronics-leads` before merging (enforced by CODEOWNERS).

---

## Conventions

- **Symbol names:** `<Manufacturer>_<PartNumber>` (e.g., `TI_INA228`, `Molex_43045-0412`)
- **Footprint names:** follow IPC-7351 where applicable
- All footprints must include courtyard, fab layer outline, silkscreen, and a correct 3D model reference
- Every symbol must have `Manufacturer`, `MPN`, and at least one `Datasheet` field filled in
- Preferred and alternate part numbers must both be specified
