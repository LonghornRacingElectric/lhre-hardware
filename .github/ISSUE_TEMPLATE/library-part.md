---
name: Library part
about: Add a new symbol, footprint, or 3D model to the LHRE shared libraries
labels: "type:library"
---

## Part name

<!-- Descriptive name, e.g. "TCAN1462 CAN transceiver" -->

## Manufacturer

## Manufacturer part number (MPN)

## Datasheet URL

## What is needed?

- [ ] Symbol (`.kicad_sym`)
- [ ] Footprint (`.kicad_mod` in a `.pretty` folder)
- [ ] 3D model (`.step` / `.wrl`)

## Review checklist

### Symbol
- [ ] Pin numbers match the datasheet
- [ ] Pin types are correct (input, output, power, passive)
- [ ] `Manufacturer`, `MPN`, and `Datasheet` fields are filled in
- [ ] `Footprint` field references the correct LHRE footprint

### Footprint
- [ ] Pad dimensions match the manufacturer recommended land pattern
- [ ] Courtyard is at least 0.25 mm outside the component body
- [ ] Pin 1 / polarity is marked
- [ ] 3D model reference is set with correct alignment

### General
- [ ] Verified against datasheet (not just trusted from SnapEDA/Ultra Librarian)
- [ ] Alternate / second-source part numbers noted
