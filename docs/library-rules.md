# Library Rules

This document explains the rules for adding and maintaining parts in the LHRE shared KiCad libraries.

---

## Library PR workflow

1. Open an issue using the **Library part** template.
2. Create a branch: `lib/add-<part-description>` (e.g., `lib/add-tcan1462`).
3. Add the symbol, footprint, and 3D model (if available).
4. Verify everything against the manufacturer datasheet.
5. Open a PR and self-check against the checklists below.
6. Request review from `@LonghornRacingElectric/electronics-leads`.
7. Merge only after approval.

Keep library PRs small and focused — one part or a closely related group of parts per PR. Do not bundle library changes with board design changes in the same PR.

---

## Do not trust SnapEDA / Ultra Librarian / vendor imports blindly

Imported symbols and footprints from external tools frequently have errors:

- Wrong pin numbering or pin names
- Incorrect land patterns (pad sizes, spacing, courtyard)
- Missing or wrong 3D model alignment
- Missing fields (no MPN, no datasheet URL)

Always verify imported parts against the manufacturer's recommended land pattern and package drawing in the datasheet.

---

## Symbol checklist

- [ ] Symbol name follows `<Manufacturer>_<PartNumber>` convention
- [ ] Pin numbers match the datasheet exactly
- [ ] Pin names are descriptive (avoid generic names like "A", "B", "C" for function pins)
- [ ] Pin types are set correctly (input, output, bidirectional, power in, power out, passive)
- [ ] Symbol body is clear and readable (pins not overcrowded)
- [ ] `Manufacturer` field is filled in
- [ ] `MPN` field is filled in with the exact manufacturer part number
- [ ] `Datasheet` field contains a direct URL to the product datasheet
- [ ] `Footprint` field references the correct LHRE footprint
- [ ] Alternate/second-source part numbers are documented (in a field or description)
- [ ] Symbol passes ERC without errors

---

## Footprint checklist

- [ ] Footprint name follows IPC-7351 convention where applicable
- [ ] Pad dimensions and spacing match the manufacturer recommended land pattern in the datasheet
- [ ] Courtyard is present and at least 0.25 mm outside the component body
- [ ] Fab layer outline matches component body dimensions
- [ ] Silkscreen includes reference designator and component outline (does not overlap pads)
- [ ] Pin 1 / polarity is marked on silkscreen and fab layers
- [ ] Correct 3D model reference is set with correct position/rotation/scale
- [ ] Footprint passes DRC without errors

---

## Connector-specific checklist

- [ ] Pin 1 orientation matches the mating direction when installed on the board
- [ ] Mating connector part number is documented (in the symbol description or a `Mating_PN` field)
- [ ] Polarization is correct (connectors that can be inserted backwards should be noted)
- [ ] Mechanical retention features (locking tabs, mounting ears) are included in the footprint courtyard

---

## HV / safety-critical parts checklist

For any part used in a high-voltage or safety-critical context:

- [ ] Voltage rating exceeds the application voltage with appropriate derating
- [ ] Isolation voltage (for isolated components) is documented
- [ ] Creepage and clearance specifications are documented
- [ ] Thermal rating is documented
- [ ] Footprint includes isolation gap dimensions on a dedicated layer or in the courtyard

---

## Rule: do not edit verified footprints in place

Once a footprint has been used in a fabricated board, **do not modify it in place**. If you need a corrected version, create a new footprint with a version suffix (e.g., `Molex_43045-0412_v2`) and open a library PR documenting the change. Modifying a verified footprint in place silently changes all boards that reference it.
