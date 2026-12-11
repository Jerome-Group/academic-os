# Academic OS verification map

Follow the [verify skill](../SKILL.md) for the build, readiness checks and evidence.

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
- [Repository pull-request verification](local-verification.md)

Full maintenance runs every listed workflow and `capabilities check --profile full`.
Run `node scripts/check-formal-bindings.mjs` for source bindings and declared
flow charts. The `coverage` and `full` profiles also run it.
Interactive credential authorization and Calendar local setup require the
Owner’s session. The Services workflow uses synthetic Calendar setup.
