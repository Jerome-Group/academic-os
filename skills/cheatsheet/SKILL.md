---
name: cheatsheet
description: Prepare or revise a cheatsheet with source coverage, bound build evidence and portable review.
disable-model-invocation: true
argument-hint: "[module code] <assessment name | create | revise | audit | verify | package-review>"
---

# Cheatsheet

Resolve the Module with the installed `scripts/find-candidates.zsh`. For an assessment-only
request, run it from the caller's working directory. For a Module code, pass the code to search
the standard Drive mounts. Ask if no candidate or several distinct paths match. State the resolved
folder.

Read its `AGENTS.md` and `docs/40 Cheatsheet Procedure.md`.

- For create or revise, start at **Resolve assessment context and enumerate sources**. Use the bundled
  `prepare` report to read the Profile and the JSON Definition and Source Map at the reported
  paths and digests. Resolve gaps that affect scope and permission.
- For audit, verify or package-review, start with the existing release manifest and cited evidence.
  Prepare again when the request needs current assessment facts.

Use Node 24 and the installed `scripts/cheatsheet-tool.mjs`. Run `schema` for command inputs.
Follow the pinned procedure through verification and report the release pair and exact review
state. Use the [layout interface](references/layout-interface.md) and
[JSON manifest example](references/manifest-example.json) where the procedure calls for them.
