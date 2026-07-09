# Review Process

This document describes the three review gates every fabricated board must pass.

---

## Schematic review

**Required before layout begins.**

Open a PR, add the `review:schematic` label, and request a reviewer. For HV/safety-critical boards, request two reviewers.

### Schematic review checklist

- [ ] All requirements from the issue are met
- [ ] Connector pinouts match harness documentation
- [ ] Voltage and current ratings are appropriate for every component
- [ ] Power protection: fusing, reverse polarity, TVS diodes, clamping
- [ ] Isolation barriers are correct (HV/LV, signal/power)
- [ ] Pull states defined for every MCU input and output
- [ ] Fault behavior is safe (fail-open vs. fail-closed is intentional)
- [ ] Signal grounds and power grounds are intentional and documented
- [ ] MCU pins: boot mode, programming/debug interface, NRST
- [ ] CAN: termination resistors placed correctly
- [ ] Power sequencing is correct and documented
- [ ] Test points exist for every critical net
- [ ] All components have manufacturer part numbers and alternates
- [ ] ERC is clean, or every exception is documented with a justification comment

---

## Layout review

**Required before generating Gerbers.**

Add the `review:layout` label and request a reviewer.

### Layout review checklist

- [ ] Footprints match manufacturer recommended land patterns (checked against datasheet, not only KiCad 3D view)
- [ ] Connector orientation and pin 1 labeling are correct
- [ ] Mounting holes match enclosure or bracket design
- [ ] Enclosure clearances and harness bend radii are respected
- [ ] Creepage and clearance distances meet IPC-2221 for the board's voltage domain
- [ ] High-current trace widths and copper pours are sized appropriately (IPC-2221 or calculator)
- [ ] Via thermal relief and current capacity are adequate
- [ ] Thermal paths for power dissipating components are correct
- [ ] Sensitive analog signals are shielded from switching noise
- [ ] CAN differential pair length-matched and impedance-controlled
- [ ] isoSPI (if present) routed according to ADBMS layout guidelines
- [ ] Gate drive loops are tight
- [ ] Return paths are not interrupted under sensitive signals
- [ ] Silkscreen includes: board name, revision, connector labels, pin 1 markers, polarity markings, test point labels, and any safety warnings
- [ ] DRC is clean, or every exception is documented
- [ ] 3D view checked for mechanical conflicts and enclosure fit

### Safety-critical boards (HVC, BatteryManagementBoard, DischargeBoard, SenseBoard, Inverter)

One reviewer must specifically check the **physical implementation**, not just verify the schematic is correct:

- [ ] HV creepage/clearance margins verified against voltage levels and regulatory requirements
- [ ] Isolation gaps visible in layout match isolation voltage specifications
- [ ] High-current connectors and traces are thermally and mechanically adequate

---

## Fabrication release checklist

**Required before tagging and ordering.**

Use the **Fabrication release** issue template and open a release PR.

- [ ] Correct board revision and project name in silkscreen
- [ ] Gerbers regenerated from the **merged `main` commit** (not a local copy)
- [ ] Drill and fabrication outputs verified in a Gerber viewer (e.g., KiCad Gerber Viewer, gerbv)
- [ ] BOM part numbers verified — no EOL, no long-lead parts without approval
- [ ] Assembly drawing verified
- [ ] Pick-and-place file verified (all polarized parts reviewed)
- [ ] Connector orientation reviewed in assembly drawing
- [ ] Mounting holes and mechanical interfaces verified
- [ ] Stackup and fabrication notes confirmed with the manufacturer
- [ ] DRC clean or all exceptions documented
- [ ] ERC clean or all exceptions documented
- [ ] Test and bring-up plan linked
- [ ] GitHub Release created from tag with fabrication ZIP, BOM, assembly PDF, and release notes attached

---

## Safety-critical board review expectations

The following boards require **two approvals** (board owner + one independent reviewer):

- `HighVoltageController`
- `BatteryManagementBoard`
- `DischargeBoard`
- `SenseBoard`
- `Inverter`

The independent reviewer must be a different person from the designer and should be a lead or systems engineer with relevant domain knowledge. Do not request reviews only from people on the same sub-team.
