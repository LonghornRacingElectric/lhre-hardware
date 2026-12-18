# LHRE Hardware

[Team dashboard](https://longhornracingelectric.github.io/lhre-hardware/) · [Hardware review runs](https://github.com/LonghornRacingElectric/lhre-hardware/actions/workflows/hardware-review.yml)

Browse the Power Distribution Unit and Board Emitting Vehicle Outputs directly from committed KiCad designs. Select a board and revision, then open **Findings** or **Connectors** to jump into the layout and schematic. **Activity** shows reviews across branches.

## Team dashboard

GitHub Pages hosts a public, read-only snapshot. The published time links to the exact Actions run. **Saved checks** opens the recorded connector, ERC, DRC and parity results. Use **Refresh** to check for a newer publication. An open tab also checks every three minutes. Local reruns, raw report downloads and native schematic PDF export are available in the local app only.

[Hardware review](../.github/workflows/hardware-review.yml) runs on GitHub-hosted Ubuntu runners. No team laptop, service account, personal token or always-on server is required.

- After the workflow reaches `main`, the schedule requests a scan every 15 minutes, including branches that predate the workflow. GitHub can delay scheduled jobs and [disables them after 60 days of inactivity in public repositories](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Relevant pushes to `main` also trigger a build. Maintainers can use **Actions → Hardware review → Run workflow** on `main` to rebuild immediately. Manual runs on other refs run the tests only and explain the skipped review in the run summary.
- The workflow checks out full history with read access. It reads commits from branches as data. Pull request runs test the software without publishing. A separate job has only the Pages and identity permissions needed to deploy the generated site through the `github-pages` environment. Keep that environment restricted to `main` and set **Settings → Pages → Source** to **GitHub Actions**.
- A scheduled scan compares the current branch histories, metadata and site code with `review-state.json` on the live site. A match skips the tool install, review and deployment. Only history older than the first review pair is deferred. If a push contains multiple design commits, the next scan processes each in order. Commits without a complete KiCad project are skipped. An empty layout still gets a schematic check. Branches deleted before a scan may be missed.
- An updated build runs the regression suite, installs matching KiCad 10.0 packages from the official stable PPA and verifies the KiCad Happy 3.0.2 archive by SHA-256. The runner caches only machine-generated reports from the public checkout. Cache contents must be treated as public. Eviction causes compatible reports to be regenerated from Git.
- Pages receives the viewer and data derived from public Git history. It excludes the working checkout, private settings, full analyzer output and tool installations. The job summary links each reviewed commit and reports counts. Rule violations are review evidence. A failed build, incomplete check or failed deployment leaves the last successful publication available. Inspect the latest run in Actions if the site looks stale.

## Start locally

Install Node.js 20 or newer and Git. Use a full clone with the main branch and the board history you want to review. Start the site from the repository root. Automatic fetching and review are enabled by default. The KiCad CLI and KiCad Happy are optional and have separate setup steps below.

```sh
node website/server.mjs
```

Open [127.0.0.1:8765](http://127.0.0.1:8765). Use Ctrl+C to stop a foreground run. For server development, `node --watch website/server.mjs` restarts on server edits. Browser files only need a page reload. Set `PORT` to change the port. Run `npm --prefix website test` for the regression suite.

## Continuous review

By default the Node server fetches branch heads from `origin` at startup and every 60 seconds while it runs. The browser can be closed. The server updates `refs/remotes/origin/*` without switching branches, touching the working files, publishing changes or prompting for credentials. The site reads local branches too. It skips uncommitted edits. If the fetch fails, **Activity** shows a warning and the reviewer continues with local refs. **Fetch now** requests an immediate scan.

- Start this only in a trusted checkout with a trusted remote. Automatic checks run installed tools on fetched design files in temporary directories. Use `LHRE_FETCH=0` for local refs only or `LHRE_AUTO_REVIEW=0` to disable the worker and fetching entirely. Set these in the environment before starting the server.
- The first scan schedules each distinct project's current design commit and its immediate predecessor where available. Subsequent scans queue unseen design commits in ancestry order, including intermediate commits in one push. The worker catches up on restart for commits still present in the tracked histories. A branch created and deleted between fetches can escape the scan. Fetching leaves stale tracking refs in place.
- Each project and commit is reviewed once across shared branch histories. The worker checks connector assignments, runs KiCad Happy if configured, and runs available native ERC, DRC and KiCad 10 parity checks. It skips PCB checks for an empty layout. Jobs run sequentially, reuse compatible saved results and retry failures after five minutes. A tool upgrade can trigger a fresh review.
- The worker saves its progress in `monitor.json` alongside `settings.json`, KiCad Happy reports in `reports/` and native checks in `native/`. The default data directory is `%USERPROFILE%\AppData\Local\LHRE Hardware` on Windows and `~/.local/share/lhre-hardware` elsewhere. Set `LHRE_HARDWARE_HOME` for a separate cache, for example when using a different clone. Run a single reviewer per data directory.

### Read changes

**Findings** shows **All current**, **New** and **Resolved** when there is an earlier compatible review. The baseline is the last successfully reviewed design ancestor for the same project and tool version. Merge comparisons prefer first-parent history. A first report is a baseline. A KiCad Happy run with diagnostics is excluded from change comparisons. Changing the connector comparison has no effect on review history.

The URL retains the selected commit and **New** or **Resolved** filter when you reload it. Click a new finding to inspect the current design. A resolved finding opens the previous commit, where the evidence and geometry still exist. **Back to resolved** restores the list and filters. For example, compare PDU Rev B `42fe690` with `6aafddd` and search for `D10` under **Resolved**. The earlier report flags a D10/R22 courtyard overlap. **Run checks** shows native changes separately, including the previous messages for resolved items.

“Resolved” means absent in the later report. Confirm any fix against the design. KiCad Happy comparisons use the rule and its affected parts, pins, nets or scope, with tracking IDs as tie-breakers. Native checks use rule, sheet and item UUIDs where available, with text or affected nets for some rules. KiCad can choose different endpoints for the same missing connection. DRC compares the number of missing connections on each exact net, so it can miss an endpoint change if the count stays constant. Renames, library differences, changed report wording and analyzer heuristics can affect matching. Results are local and do not set GitHub review or release status.

## Try a review

1. Open **PDU** and choose **Rev B**. When `origin/arav/pdu-revb` is available, this is the default design. In History, open `42fe690`, “Worked on layout”. Its first parent is `6aafddd`.
2. Choose **Connectors** and inspect J9. Pins 1, 3, 4 and 6 changed CAN assignments. Pins 2 and 5 stayed on GND. Select a row, then **Show on schematic** to jump to the harness symbol. Check the assignments against harness documentation before sign-off. The change itself does not establish a wiring error.
3. Switch to **PCB**. Drag to pan, scroll to zoom, choose a copper layer, or enter a reference or net and press Enter. Rotate and fit are at lower right. The expand control opens a larger workspace. Esc restores it.
4. Open **BEVO**. The initial design at `3a82e45` has no populated parent layout, so **Connectors** lists the current pinout. Try J7 or search for J2. Use **Requirements** to see documented ownership, status, review criteria and source links.
5. **History** lists KiCad changes for one project. **Activity** combines those histories. The baseline selector on a populated comparison also offers older commits from that project.

## Where the data comes from

- All local and origin branches are scanned for changes in the known project directories, regardless of branch name. Project paths are in `lib/repository.mjs`. The two PDU revisions have distinct histories. Identical branch histories collapse into aliases, and branches carrying only an older copy of main are skipped. A new BEVO revision requires actual design changes. Local board-named tags are shown separately and do not trigger reviews.
- The main header identifies the selected design commit. Requirements shows the ref tip separately, including board-level metadata from that tip. Activity timestamps are Git author dates. Source links point to GitHub and can be unavailable for local-only commits.
- Connector comparison matches J, P or X followed by digits, then groups nonempty pad numbers by reference and compares their net names. It ignores unnumbered mechanical holes, folds repeated copper for the same pin, and retains hierarchical paths. Renames can appear as reassignments. This is not an electrical-equivalence or harness-continuity check.
- The interactive previews render source geometry locally. The PCB uses saved zone fills, sampled arcs and simplified graphics, omits silkscreen text, and can initially hide parts outside the board outline. Search or pan to inspect those parts. The schematic approximates type, pin styles and graphics. Cross-probing uses references, sheet filenames and pad numbers. Symbols without a matching footprint or visible pin may have no target. Early commits may contain empty KiCad files.

## Local checks and plots

[KiCad CLI](https://docs.kicad.org/10.0/en/cli/cli.html) is optional. KiCad 10 is recommended for these files. The server tries `KICAD_CLI`, PATH and conventional Windows and macOS installation paths. Set `KICAD_CLI` to the absolute executable path and restart if detection fails.

**Run checks** compares connector assignments and can run ERC or DRC on demand. DRC uses the saved zones and includes unrouted items. With KiCad 10, schematic parity is requested and reported separately when available. Expand a category for messages and coordinates in millimeters. Excluded findings are omitted. Library configuration and stale fills can affect the results. The latest successful runs are saved by commit, project and CLI version. In **Schematic**, **PDF** opens a native KiCad plot with the complete hierarchy.

The server binds to IPv4 loopback and accepts only selected project snapshots. It stages the selected project inputs and shared KiCad libraries in a fresh temporary directory for each external command, sets `KICAD_LHRE_LIB_DIR` there and removes the copy afterward. Run external checks only on trusted sources. Only one external job runs at a time. These results do not grant approval. See [the review process](../docs/review-process.md) and [release policy](../docs/release-process.md). Only tagged [GitHub Releases](https://github.com/LonghornRacingElectric/lhre-hardware/releases) are official fabrication outputs.

### KiCad Happy findings

**Review → Findings** opens the saved advisory report for this exact design commit. Choose **Run** on a new snapshot or **Rerun** to replace a saved pair. Filter by source and severity, or type a reference, net or rule such as `TV-001 IC10`. Select a row to open the first matching location. Use the other locations or the viewer footer to cross-probe. For longer lists choose a location and press **Show**. Use the arrows to move through filtered results, or **Findings** to return to the list. The address bar includes the board, revision, commit and selected finding. A link requires the same local Git history and report.

For a quick check, try `TV-001 IC10` on PDU Rev B at `42fe690` and PDU Rev A at `e1159c4`. Compare pad 15 and pin 15 on the fourth high-side switch. On BEVO Rev A at `3a82e45`, try `PP-001 U1.4` for the bootstrap pin or `CC-002 HDMI0_CLK_N` for a highlighted net. Treat severity and recommendations as the analyzer's assessment. Some rules use heuristics and can report intentional circuitry. These advisories are separate from KiCad ERC, DRC, parity and design sign-off.

#### Set up a new machine

The rest of the site works without KiCad Happy. Use the same local data directory described above.

1. Download the [KiCad Happy v3.0.2 release](https://github.com/aklofas/kicad-happy/releases/tag/v3.0.2) from the [upstream source ZIP](https://codeload.github.com/aklofas/kicad-happy/zip/refs/tags/v3.0.2). The pilot used commit `6b9767e19979cdef91631573753b1547efdbeab9`. The ZIP SHA-256 was `fdb47c07bf1f943dde57ecf85f5ada13999aa039bcc9ef9078e465ba247b4bbc`. Verify the source before running it.
2. Extract the scripts tree and license outside this repository. Use Python 3.10 or newer. This setup was tested with KiCad 10's bundled Python 3.11.5. Save `settings.json` in the local directory above, substituting the two absolute paths. Restart the server.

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

The server runs `analyze_schematic.py <root.kicad_sch> --output sch.json` followed by `analyze_pcb.py <board.kicad_pcb> --schematic sch.json --output pcb.json` on a temporary Git snapshot. The analyzers run locally with lifecycle lookups disabled. The analyzers require no downloads, provider tokens or MCP services. Keep the reports private because they contain design data. **Run checks** offers both original JSON files for download.

The `reports` directory beside the settings holds successful pairs, keyed by full Git SHA, project paths, tool identity, version and options. A failed run preserves the last valid pair. Changing the connector baseline has no effect on the analyzed design. A history entry without a matching report shows an explicit empty state. A matching saved report remains readable if the configured executable goes missing.

Locations come from structured finding fields, the active sheet hierarchy, instance references, pin numbers or unique pin names, pad coordinates, and exact net names or corroborating pins. A net highlight can cover the whole net when the report does not identify a particular segment. Project-wide checks and unresolved items show context without a jump. Exact duplicates within one analyzer are counted together. Similar summaries with different evidence remain separate. Diagnostics appear under **Analysis notes** when present.

### Other review tools

[KiCanvas](https://kicanvas.org/embedding/) is an embeddable viewer worth evaluating against these KiCad 10 files. [Kiri](https://github.com/leoheck/kiri) and [kirin](https://github.com/markhakansson/kirin) target visual comparisons across commits. [KiCad MCP Pro](https://github.com/oaslananka/kicad-mcp-pro) exposes automation through MCP. No MCP service, third-party scripts or external assets are required for this pilot.
