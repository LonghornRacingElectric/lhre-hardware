# libraries/symbols/

This directory holds KiCad symbol libraries (`.kicad_sym` files) for the LHRE shared symbol library.

## Intended files

| File | Contents |
|------|---------|
| `lhre_connectors.kicad_sym` | Connector symbols (Molex Micro-Fit, TE, Amphenol, etc.) |
| `lhre_ics.kicad_sym` | ICs, MCUs, gate drivers, isolated converters, etc. |
| `lhre_power.kicad_sym` | Power symbols: voltage regulators, MOSFETs, fuses, TVS diodes |
| `lhre_sensors.kicad_sym` | Current sensors, temperature sensors, encoders, IMUs |
| `lhre_mechanical.kicad_sym` | Mounting holes, fiducials, board outlines |
| `lhre_testpoints.kicad_sym` | Test point symbols (single pin, paired) |

These files will be created as parts are added through `lib/` PRs. Do not create them manually by copying from personal KiCad installations.

## Adding a symbol

See [docs/library-rules.md](../../docs/library-rules.md) for the symbol checklist and PR process.

Symbol naming convention: `<Manufacturer>_<PartNumber>`

Examples:
- `TI_INA228`
- `Molex_43045-0412`
- `STM_STM32G0B1KET6`
- `Vishay_CRCW04021K00FKED`
