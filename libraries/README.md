# libraries/

Shared KiCad libraries used across all boards in this repository.

## Structure

```
libraries/
├── symbols/          # KiCad symbol libraries (.kicad_sym)
├── footprints/       # KiCad footprint libraries (.pretty directories)
└── 3dmodels/         # 3D model files (.step, .wrl)
```

## Using the libraries in a KiCad project

In KiCad, add the library paths relative to the project file using the `${KIPRJMOD}` and `${KICAD_3RD_PARTY}` variables, or — preferably — configure path substitutions in your `kicad_common.json` to point at this repository's `libraries/` directory.

Recommended approach: set a path substitution variable `LHRE_LIB` pointing to `<repo root>/libraries` and reference libraries as:

- Symbol: `${LHRE_LIB}/symbols/lhre-symbols.kicad_sym`
- Footprint: `${LHRE_LIB}/footprints/lhre-footprints.pretty`
- 3D model: `${LHRE_LIB}/3dmodels/`

## Adding a new part

1. Open a PR on a branch named `lib-<part-description>` (e.g. `lib-add-lt3748`).
2. Add the symbol to `symbols/`, the footprint to `footprints/`, and the 3D model (if available) to `3dmodels/`.
3. Verify the footprint against the manufacturer's recommended land pattern.
4. Get approval from `@LonghornRacingElectric/electronics-leads` before merging (enforced by CODEOWNERS).

## Conventions

- Symbol names: `<Manufacturer>_<PartNumber>` (e.g. `TI_INA228`)
- Footprint names follow IPC-7351 naming where applicable
- All footprints must include courtyard, fab layer, silkscreen, and correct 3D model reference
- Preferred and alternate part numbers must be filled in the symbol properties
