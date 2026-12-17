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
2. Choose **Connectors** and inspect J9. Pins 1, 3, 4 and 6 changed CAN assignments. Pins 2 and 5 stayed on GND. Select a row, then **Show on schematic** to jump to the harness symbol. Check the assignments against harness documentation before sign-off. The change itself does not establish a wiring error.
3. Switch to **PCB**. Drag to pan, scroll to zoom, choose a copper layer, or enter a reference or net and press Enter. Rotate and fit are at lower right. The expand control opens a larger workspace. Esc restores it.
4. Open **BEVO**. The initial design at `3a82e45` has no populated parent layout, so **Connectors** lists the current pinout. Try J7 or search for J2. Use **Requirements** to see documented ownership, status, review criteria and source links.
5. **History** lists KiCad changes for one project. **Activity** combines those histories. The baseline selector on a populated comparison also offers older commits from that project.

## Where the data comes from

- The server reads local `main`, `origin/main` and local branches, remote-tracking refs and tags whose names contain a PDU or BEVO identifier. Project paths are in `lib/repository.mjs`. Rev A and Rev B are separate PDU projects. Matching project trees collapse into one design with aliases where applicable. A branch named Rev B does not itself establish a new BEVO revision.
- The main header identifies the selected design commit. Requirements shows the ref tip separately, including board-level metadata from that tip. Activity timestamps are Git author dates. Source links point to GitHub and can be unavailable for local-only commits.
- **Refresh** rereads local Git refs. **Watch** checks them every 45 seconds while this tab is open. It does not poll GitHub or infer pushes. To bring down newer remote-tracking refs, run `git fetch origin` yourself and refresh. Nothing in the server fetches, checks out, stages or edits designs. Uncommitted edits are excluded.
- Connector comparison matches J, P or X followed by digits, then groups nonempty pad numbers by reference and compares their net names. It ignores unnumbered mechanical holes, folds repeated copper for the same pin, and retains hierarchical paths. Renames can appear as reassignments. This is not an electrical-equivalence or harness-continuity check.
- The interactive previews render source geometry locally. The PCB uses saved zone fills, sampled arcs and simplified graphics, omits silkscreen text, and can initially hide parts outside the board outline. Search or pan to inspect those parts. The schematic approximates type, pin styles and graphics. Cross-probing uses references, sheet filenames and pad numbers. Symbols without a matching footprint or visible pin may have no target. Early commits may contain empty KiCad files.

## Local checks and plots

[KiCad CLI](https://docs.kicad.org/10.0/en/cli/cli.html) is optional. KiCad 10 is recommended for these files. The server tries `KICAD_CLI`, PATH and conventional Windows and macOS installation paths. Set `KICAD_CLI` to the absolute executable path and restart if detection fails.

**Run checks** compares connector assignments and can run ERC or DRC on demand. DRC uses the saved zones and includes unrouted items. With KiCad 10, schematic parity is requested and reported separately when available. Expand a category for messages and coordinates in millimeters. Excluded findings are omitted. Library configuration and stale fills can affect the results. ERC and DRC results live in this browser tab. In **Schematic**, **PDF** opens a native KiCad plot with the complete hierarchy.

The server binds to IPv4 loopback and accepts only selected project snapshots. It stages the selected project inputs and shared KiCad libraries in a fresh temporary directory for each external command, sets `KICAD_LHRE_LIB_DIR` there and removes the copy afterward. Run external checks only on trusted sources. Only one external job runs at a time. These results do not grant approval. See [the review process](../docs/review-process.md) and [release policy](../docs/release-process.md). Only tagged [GitHub Releases](https://github.com/LonghornRacingElectric/lhre-hardware/releases) are official fabrication outputs.

### KiCad Happy findings

**Review → Findings** opens the saved advisory report for this exact design commit. Choose **Run** on a new snapshot or **Rerun** to replace a saved pair. Filter by source and severity, or type a reference, net or rule such as `TV-001 IC10`. Select a row to open the first matching location. Use the other locations or the viewer footer to cross-probe. For longer lists choose a location and press **Show**. Use the arrows to move through filtered results, or **Findings** to return to the list. The address bar includes the board, revision, commit and selected finding. A link requires the same local Git history and report.

For a quick check, try `TV-001 IC10` on PDU Rev B at `42fe690` and PDU Rev A at `e1159c4`. Compare pad 15 and pin 15 on the fourth high-side switch. On BEVO Rev A at `3a82e45`, try `PP-001 U1.4` for the bootstrap pin or `CC-002 HDMI0_CLK_N` for a highlighted net. Treat severity and recommendations as the analyzer's assessment. Some rules use heuristics and can report intentional circuitry. These advisories are separate from KiCad ERC, DRC, parity and design sign-off.

#### Set up a new machine

The rest of the site works without this tool. On the pilot machine, the settings and scripts already live under `%USERPROFILE%\AppData\Local\LHRE Hardware`. The default on other platforms is `~/.local/share/lhre-hardware`. Set `LHRE_HARDWARE_HOME` to use a different directory.

1. Download the [KiCad Happy v3.0.2 release](https://github.com/aklofas/kicad-happy/releases/tag/v3.0.2) from the [upstream source ZIP](https://codeload.github.com/aklofas/kicad-happy/zip/refs/tags/v3.0.2). The pilot used commit `6b9767e19979cdef91631573753b1547efdbeab9`. The ZIP SHA-256 was `fdb47c07bf1f943dde57ecf85f5ada13999aa039bcc9ef9078e465ba247b4bbc`. Verify the source before running it.
2. Extract the scripts tree and license outside this repository. Use Python 3.10 or newer. The pilot uses KiCad 10's bundled Python 3.11.5. Save `settings.json` in the local directory above, substituting the two absolute paths. Restart the server.

```json
{
  "python": "C:/Tools/Python/python.exe",
  "scripts": "C:/Tools/kicad-happy-3.0.2/skills/kicad/scripts",
  "version": "3.0.2",
  "commit": "6b9767e19979cdef91631573753b1547efdbeab9"
}
```

Alternatively, `KICAD_HAPPY_PYTHON`, `KICAD_HAPPY_SCRIPTS` and `KICAD_HAPPY_VERSION` override the file together. Update the version and commit when changing tools. The application trusts these local settings and never accepts tool paths from a browser or a board revision.

#### How a report is built

The server runs `analyze_schematic.py <root.kicad_sch> --output sch.json` followed by `analyze_pcb.py <board.kicad_pcb> --schematic sch.json --output pcb.json` on a temporary Git snapshot. The analyzers run locally with lifecycle lookups disabled. No downloads, provider tokens or MCP services are needed at runtime. Keep the reports private because they contain design data. **Run checks** offers both original JSON files for download.

The `reports` directory beside the settings holds successful pairs, keyed by full Git SHA, project paths, tool identity, version and options. A failed run preserves the last valid pair. Changing the connector baseline has no effect on the analyzed design. A history entry without a matching report shows an explicit empty state. A matching saved report remains readable if the configured executable goes missing.

Locations come from structured finding fields, the active sheet hierarchy, instance references, pin numbers or unique pin names, pad coordinates, and exact net names or corroborating pins. A net highlight can cover the whole net when the report does not identify a particular segment. Project-wide checks and unresolved items show context without a jump. Exact duplicates within one analyzer are counted together. Similar summaries with different evidence remain separate. Diagnostics appear under **Analysis notes** when present.

### Other review tools

[KiCanvas](https://kicanvas.org/embedding/) is an embeddable viewer worth evaluating against these KiCad 10 files. [Kiri](https://github.com/leoheck/kiri) and [kirin](https://github.com/markhakansson/kirin) target visual comparisons across commits. [KiCad MCP Pro](https://github.com/oaslananka/kicad-mcp-pro) exposes automation through MCP. No MCP service, third-party scripts or external assets are required for this pilot.
