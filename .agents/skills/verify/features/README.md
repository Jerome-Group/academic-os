# Academic OS verification map

The capability index owns action metadata and test mappings. This map groups user journeys and their evidence limits.
Capture a fresh index after building. Inspect the selected action's prerequisites, writes and risk flags before using it.

Use the parent skill's launch and doctor instructions, including its owned fixture directory and temporary-directory environment.
Run a fresh doctor before each feature, with a unique log name. Drive features serially.
Keep raw fixture proof after process teardown. Record each feature as passed, failed or verified-unreachable with its attempted route and missing prerequisite.

The [feature map](../feature-map.json) owns workflow IDs and formal skill assignments.
Choose the matching journey for its commands and evidence.

- [Discovery, readiness and importer observations](discovery-imports.md)
- [Generated control publication](controls-publication.md)
- [Generated Module activity evidence](module-activity.md)
- [Synthetic Module verification and frozen evaluation](module-verification.md)
- [Native inventory](native-inventory.md)
- [Native artifact migration plan](native-artifact-plan.md)
- [Module JSON records](module-record-migration.md)
- [Module and Research-project lifecycle](folder-lifecycle.md)
- [Tasks, Calendar and Operations](services.md)
- [Teaching and cheatsheet releases](teaching.md)
- [Maintenance and curation](maintenance.md)

Full maintenance runs every listed workflow and `capabilities check --profile full`.
Full checks cover repository checks and synthetic fixtures. They do not turn untested or live-only actions into observed behavior.
Product verification runs locally under [ADR-0047](https://github.com/Jerome-Group/academic-os/blob/9eba926793051573a9bb44e60281e26cd1abb9c6/docs/adr/0047-product-verification-runs-locally.md).
Hosted Organisation conformance supplies separate policy evidence.
Run `node scripts/check-formal-bindings.mjs` from the repository root for fast source-binding
and chart availability checks. The `coverage` and `full` profiles also run this check.
When it reports drift, use the named skill to replay the runtime checks, regenerate its
chart and refresh the evidence binding. A matching hash records source applicability.
Interactive `credentials authorize` and `calendar local setup` require the Owner's session and are not invoked by verification.
Synthetic `calendar setup` is covered by services. Full includes the separate bounded formal skill; follow the parent doctor and retention instructions.
