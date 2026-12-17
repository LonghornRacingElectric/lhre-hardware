# LHRE Hardware

A local review site for the Power Distribution Unit and Board Emitting Vehicle Outputs. It reads commits from this repository. There is no database, hosted viewer, account, token, build step or npm dependency.

## Start

Install Node.js 20 or newer and Git. Run from the repository root.

```sh
node website/server.mjs
```

Open [127.0.0.1:8765](http://127.0.0.1:8765). Use Ctrl+C to stop a foreground run. For server development, `node --watch website/server.mjs` restarts on server edits. Browser files only need a page reload. Set `PORT` to change the port. Run `npm --prefix website test` for the regression suite.

## Try a review

1. Open **PDU** and choose **Rev B**. When `origin/arav/pdu-revb` is available, this is the default design. In History, open `42fe690`, “Worked on layout”. Its first parent is `6aafddd`.
2. Inspect J9. Pins 1, 3, 4 and 6 changed CAN assignments. Pins 2 and 5 stayed on GND. Select a row, then **Show on schematic** to jump to the harness symbol. Check the assignments against harness documentation before sign-off. The change itself does not establish a wiring error.
3. Switch to **PCB**. Drag to pan, scroll to zoom, choose a copper layer, or enter a reference or net and press Enter. Rotate and fit are at lower right. The expand control opens a larger workspace. Esc restores it.
4. Open **BEVO**. The initial design at `3a82e45` has no populated parent layout, so the inspector lists the current pinout. Try J7 or search for J2. Use **Requirements** to see documented ownership, status, review criteria and source links.
5. **History** lists KiCad changes for one project. **Activity** combines those histories. The baseline selector on a populated comparison also offers older commits from that project.

## Where the data comes from

- The server reads local `main`, `origin/main` and local branches, remote-tracking refs and tags whose names contain a PDU or BEVO identifier. Project paths are in `lib/repository.mjs`. Rev A and Rev B are separate PDU projects. Matching project trees collapse into one design with aliases where applicable. A branch named Rev B does not itself establish a new BEVO revision.
- The main header identifies the selected design commit. Requirements shows the ref tip separately, including board-level metadata from that tip. Activity timestamps are Git author dates. Source links point to GitHub and can be unavailable for local-only commits.
- **Refresh** rereads local Git refs. **Watch** checks them every 45 seconds while this tab is open. It does not poll GitHub or infer pushes. To bring down newer remote-tracking refs, run `git fetch origin` yourself and refresh. Nothing in the server fetches, checks out, stages or edits designs. Uncommitted edits are excluded.
- Connector comparison matches J, P or X followed by digits, then groups nonempty pad numbers by reference and compares their net names. It ignores unnumbered mechanical holes, folds repeated copper for the same pin, and retains hierarchical paths. Renames can appear as reassignments. This is not an electrical-equivalence or harness-continuity check.
- The interactive previews render source geometry locally. The PCB uses saved zone fills, sampled arcs and simplified graphics, omits silkscreen text, and can initially hide parts outside the board outline. Search or pan to inspect those parts. The schematic approximates type, pin styles and graphics. Cross-probing uses references, sheet filenames and pad numbers. Symbols without a matching footprint or visible pin may have no target. Early commits may contain empty KiCad files.

## Local checks and plots

[KiCad CLI](https://docs.kicad.org/10.0/en/cli/cli.html) is optional. KiCad 10 is recommended for these files. The server tries `KICAD_CLI`, PATH and conventional Windows and macOS installation paths. Set `KICAD_CLI` to the absolute executable path and restart if detection fails.

**Run checks** compares connector assignments and can run ERC or DRC on demand. DRC uses the saved zones and includes unrouted items. With KiCad 10, schematic parity is requested and reported separately when available. Expand a category for messages and coordinates in millimeters. Excluded findings are omitted. Library configuration and stale fills can affect the results. Reports live in this browser tab. In **Schematic**, **PDF** opens a native KiCad plot with the complete hierarchy.

The server binds to IPv4 loopback and accepts only selected project snapshots. It stages the selected project inputs and shared KiCad libraries in a fresh temporary directory for each external command, sets `KICAD_LHRE_LIB_DIR` there and removes the copy afterward. Run external checks only on trusted sources. Only one external job runs at a time. These results do not grant approval. See [the review process](../docs/review-process.md) and [release policy](../docs/release-process.md). Only tagged [GitHub Releases](https://github.com/LonghornRacingElectric/lhre-hardware/releases) are official fabrication outputs.

### Optional advisory reports

The optional [kicad-happy v3.0.2](https://github.com/aklofas/kicad-happy/releases/tag/v3.0.2) adapter uses a separately installed, trusted local copy. No scripts are downloaded or bundled. Set both absolute paths before starting the server. For example, in PowerShell, substitute your own locations.

```powershell
$env:KICAD_HAPPY_PYTHON = 'C:\Tools\Python\python.exe'
$env:KICAD_HAPPY_SCRIPTS = 'C:\Tools\kicad-happy\skills\kicad\scripts'
node website/server.mjs
```

The **kicad-happy analysis** control appears only when the interpreter and both scripts exist. It runs `analyze_schematic.py` on the selected root sheet, then passes that JSON to `analyze_pcb.py` with the matching board. The two reports can be saved as JSON. The tests exercise the command handoff and failure handling with local substitutes. They do not validate a third-party release.

### Other review tools

[KiCanvas](https://kicanvas.org/embedding/) is an embeddable viewer worth evaluating against these KiCad 10 files. [Kiri](https://github.com/leoheck/kiri) and [kirin](https://github.com/markhakansson/kirin) target visual comparisons across commits. [KiCad MCP Pro](https://github.com/oaslananka/kicad-mcp-pro) exposes automation through MCP. No MCP service, third-party scripts or external assets are required for this pilot.
