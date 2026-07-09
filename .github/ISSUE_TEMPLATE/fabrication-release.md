---
name: Fabrication release
about: Track a board release for ordering
labels: "review:release"
---

## Board

<!-- Board folder name and board ID, e.g. HighVoltageController (hvc) -->

## Revision

<!-- e.g. Rev A -->

## Fabrication iteration

<!-- e.g. fab1 (first order of this revision), fab2 (re-order or re-spin) -->

## Release tag

<!-- e.g. hvc-rev-a-fab1 -->

## Release checklist

- [ ] Correct board revision and name in silkscreen
- [ ] Gerbers generated from the **merged `main` commit** (not a local copy)
- [ ] Drill and fabrication outputs verified in a Gerber viewer
- [ ] BOM part numbers verified — no EOL or long-lead parts without approval
- [ ] Assembly drawing verified
- [ ] Pick-and-place file verified
- [ ] Polarized components reviewed (all oriented correctly in assembly drawing)
- [ ] Connector orientation reviewed
- [ ] Mounting holes and enclosure interfaces verified
- [ ] Stackup and fabrication notes confirmed with manufacturer
- [ ] ERC clean or all exceptions documented
- [ ] DRC clean or all exceptions documented
- [ ] Test and bring-up plan linked

## Manufacturing ZIP contents

- [ ] Gerbers (all copper, outline, silkscreen, paste, mask)
- [ ] Drill file
- [ ] BOM CSV
- [ ] Assembly drawing PDF
- [ ] Pick-and-place CSV
- [ ] Stackup and fab notes

## Notes

<!-- Fab house, order date, special instructions, anything notable -->
