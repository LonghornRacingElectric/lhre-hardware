---
name: Manufacturing release checklist
about: Track the release of a fabrication package for ordering
labels: "review:release"
---

## Board and revision
<!-- e.g. "HVC Rev 4 — hvc-r4.0-fab1" -->

## Release PR
<!-- Link to the merged release PR -->

## Outputs checklist

- [ ] Correct board revision marked in silkscreen
- [ ] Gerbers regenerated from the **merged** commit (not a local copy)
- [ ] Drill and fabrication outputs verified in a Gerber viewer
- [ ] BOM part numbers verified — no EOL or long-lead items
- [ ] Assembly drawing verified
- [ ] Pick-and-place file verified
- [ ] Polarized components reviewed
- [ ] Connector orientation reviewed
- [ ] Mounting holes and enclosure interfaces checked
- [ ] Stackup and fab notes confirmed with manufacturer
- [ ] DRC clean or all exceptions documented
- [ ] ERC clean or all exceptions documented
- [ ] Test and bring-up plan linked

## Release tag
<!-- e.g. hvc-r4.0-fab1 — create via GitHub Releases and attach the manufacturing ZIP, BOM, assembly PDF -->

## Fabrication house and order date
