---
name: repository-publication-boundary
description: Verify how the repository publication check handles exact distributed TeX paths, neighboring artifacts and content matches.
---

# Repository publication boundary

Distributed TeX assets can use exact paths under the cheatsheet skill. Their contents still
go through the publication scan. A directory-wide exception could admit coursework.

Build in owned external storage using [verify](../verify/SKILL.md). Run
`node dist/src/cli.js capabilities check --profile privacy --json` and
`npm run cheatsheet-runtime:check`. Require tracked and untracked publication candidates
to pass the scan and every distributed asset to match its canonical template bytes.

Run pstack `/statechart` on [RepositoryPublicationBoundary.tla](RepositoryPublicationBoundary.tla)
with [normal.cfg](normal.cfg), [view.mjs](view.mjs) and the
[pinned Java/TLC setup](../seed-ownership/SKILL.md). Compare [chart.mmd](chart.mmd).
Run [allow-neighbor.cfg](allow-neighbor.cfg) and [skip-content.cfg](skip-content.cfg). Require
`ExactPathOnly` and `ContentStillScanned` to fail on their respective controls.

In an owned build, widen `isInspectableSeedTemplate` to the whole distributed directory and
require the compiled neighboring-path assertion to fail. In a separate run, exempt the
distributed files from `containsAcademicText` and require the injected-content assertion to fail.
Restore and rerun the privacy profile. Refresh [coverage.json](coverage.json) after covered changes.

The model checks one TeX candidate in three placements and every combination of detected
coursework and credential markers. `isAcademicPath` classifies placement.
`containsAcademicText` and `credentialContents` classify content.
`findPublicationBoundaryViolations` reports each match independently.
The model takes pattern matches as inputs. The compiled tests cover specific markers and the
checkout inventory. Additional content and Git history require separate provenance checks.
