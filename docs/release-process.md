# Release Process

This document explains how to create an official fabrication release for an LHRE board.

---

## The golden rule

> **Never order a board from a local export, a random ZIP, or an unreviewed copy.**
> The only official fabrication output is a **tagged GitHub Release**.

A Git tag freezes the exact repo state at the time of ordering. If a board is re-spun or re-ordered, a new tag is created. This gives the team a permanent audit trail of what was actually built.

---

## Tag format

```
<board-id>-rev-<letter>-fab<n>
```

| Part | Meaning |
|------|---------|
| `<board-id>` | Short board identifier (e.g., `hvc`, `bmb`, `wheel-speed`) |
| `rev-<letter>` | Hardware revision (e.g., `rev-a`, `rev-b`) |
| `fab<n>` | Fabrication iteration for this revision (starts at `fab1`) |

### Examples

| Tag | Meaning |
|-----|---------|
| `hvc-rev-a-fab1` | HVC first revision, first fabrication run |
| `hvc-rev-b-fab1` | HVC second revision, first fabrication run |
| `bmb-rev-a-fab1` | BMB first revision, first fabrication run |
| `wheel-speed-rev-a-fab1` | Wheel Speed Board first revision, first fabrication run |
| `inverter-rev-a-fab1` | Inverter first revision, first fabrication run |

Increment `fab<n>` only when re-ordering the same revision (e.g., ordering more boards, or a small assembly correction that does not change the schematic or layout). If the schematic or layout changes, increment the revision letter and reset to `fab1`.

---

## Release workflow

### 1. Complete all reviews

Before creating a release, the board must have:

- Schematic review approved on `main`
- Layout review approved on `main`
- All DRC/ERC issues resolved or documented

### 2. Create a release branch

```bash
git checkout main
git pull
git checkout -b release/hvc-rev-b-fab1
```

### 3. Generate fabrication outputs locally

Using KiCad, generate:

- Gerbers (all copper layers, board outline, silkscreen, paste, mask)
- Drill file (excellon format)
- BOM (CSV with manufacturer PN, quantity, reference designators)
- Assembly drawing (PDF)
- Pick-and-place file (CSV)

Do **not** commit these files to the repository.

### 4. Open a release PR

Open a PR from `release/hvc-rev-b-fab1` → `main`. Use the **Fabrication release** issue template checklist as the PR description. Complete every item on the checklist before requesting review.

### 5. Get approval

At least one reviewer must approve the release PR. For HV/safety-critical boards, two reviewers are required.

### 6. Merge and tag

After approval, merge the PR. Then create the tag from the merge commit:

```bash
git tag hvc-rev-b-fab1
git push origin hvc-rev-b-fab1
```

Or create the tag through the GitHub Releases UI.

### 7. Create the GitHub Release

On GitHub, go to **Releases → Create a new release**, select the tag, and:

- Write release notes summarizing changes from the previous revision
- Attach the fabrication ZIP (Gerbers + drill + stackup notes)
- Attach the BOM CSV
- Attach the assembly drawing PDF
- Attach the PnP file

The GitHub Release is the permanent fabrication record. Do not rely on CI artifacts — they have a 90-day retention limit.

---

## Updating BOARD_STATUS.md and CHANGELOG.md

After tagging, update:

- `boards/<BoardName>/BOARD_STATUS.md` → update **Last fabricated release** and **Status**
- `boards/<BoardName>/CHANGELOG.md` → move items from `[Unreleased]` to the revision section and add the tag
