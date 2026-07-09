# Common Mistakes

A list of mistakes that LHRE team members have made or are likely to make. Read this before starting your first board.

---

## Using personal KiCad libraries

**Mistake:** Adding symbols or footprints from your personal KiCad installation or from a downloaded library that lives on your machine.

**Problem:** Your board will show "missing library" errors when anyone else opens it. The part cannot be reviewed, simulated, or updated by the team.

**Fix:** Only use parts from `libraries/` in this repository. If a part does not exist, add it through a `lib/` PR first.

---

## Committing generated files

**Mistake:** Running KiCad's export functions and then `git add`-ing the Gerbers, PDFs, BOMs, or renders into the repository.

**Problem:** Generated files are not source files. They clutter the repository, create merge conflicts, and give the false impression that they are the official fabrication package. There is no way to tell which commit they were generated from.

**Fix:** Generated files go in the GitHub Release only. The CI workflow generates them automatically for reviewer download during PRs. See [docs/release-process.md](release-process.md).

---

## Editing a verified footprint in place

**Mistake:** Opening a footprint that has already been used in a fabricated board and modifying its pad size or land pattern to fix a new part.

**Problem:** All boards that reference that footprint silently get the new (unverified) footprint. This can cause a previously-released board to fail if it is re-ordered.

**Fix:** Create a new footprint with a version suffix and open a library PR. Document why the original footprint was wrong. See [docs/library-rules.md](library-rules.md).

---

## Ordering from a local export

**Mistake:** Generating Gerbers from your local KiCad, emailing or uploading them to the fab directly without going through the repository.

**Problem:** There is no record of what was ordered. No one can verify the Gerbers match the schematic. If a bug is found, there is no baseline to diff against.

**Fix:** All boards must be ordered from a tagged GitHub Release. See [docs/release-process.md](release-process.md).

---

## Forgetting to update BOARD_STATUS.md

**Mistake:** Completing a review stage or tagging a release without updating the board's `BOARD_STATUS.md`.

**Problem:** Future team members look at the board folder and see stale information. They cannot tell whether the board has been fabricated or what the current revision is.

**Fix:** Update `BOARD_STATUS.md` whenever the status, owner, active branch, or last fabricated release changes.

---

## Unclear connector orientation

**Mistake:** Placing a connector in the schematic with pin 1 in an ambiguous position, or not verifying the board-side pin 1 orientation against the harness.

**Problem:** The connector is wired correctly in the schematic but is physically backwards on the board. The mating connector cannot plug in, or plugs in with reversed polarity.

**Fix:** During schematic review, verify pin 1 orientation against the harness documentation. During layout review, verify the connector body orientation in the 3D view.

---

## Missing test points

**Mistake:** Completing a schematic without placing test points on critical nets (power rails, CAN bus, programming lines, analog inputs).

**Problem:** Debugging and bring-up require physical access to nets. Without test points, you are probing pads and via holes with no labels.

**Fix:** During schematic review, check that test points exist on every net that needs to be probed during bring-up. Label them in the silkscreen.

---

## Unreviewed pinout changes

**Mistake:** Changing a connector pinout on a board mid-revision without updating the harness documentation and notifying the harness team.

**Problem:** The board is fabricated with a new pinout. The harness is still built for the old pinout. The car cannot run.

**Fix:** Any change to a connector pinout must be explicitly flagged in the PR description and confirmed with the harness team before the PR is merged. Check the pinout against harness documentation during every schematic review.
