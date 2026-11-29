import type { ModuleMaintenanceWorkOrder } from "./module-maintenance-work-order.js";

// The folder owns its detailed procedures. This prompt supplies the unattended authority boundary
// and the private, bounded evidence gathered immediately before the pass.
export function morningSessionPrompt(
  module: string,
  workOrder: ModuleMaintenanceWorkOrder,
  correction?: string,
): string {
  const selected = workOrder.selectedControls;
  const sourceMap = selected?.records.find(
    ({ kind }) => kind === "source-map",
  )?.path;
  const authority =
    selected === undefined
      ? "Legacy controls govern this Module. Leave authority selectors absent: publishing the first selector requires an attended migration."
      : `Selected Module records govern this Module. Read the selector ${selected.selectorPath} (SHA-256 ${selected.selectorSha256}) and each selected role below; validate the current bytes against these digests before inspection and immediately before any mounted write. Retained YAML for these roles is historical evidence only and never a fallback.\n${selected.records.map(({ kind, path, sha256 }) => `- ${kind}: ${path}; SHA-256 ${sha256}`).join("\n")}\nA null/unselected optional role is absent; retained YAML does not supply it. Preserve selected records, all control selectors, and their absence byte-for-byte. This unattended pass cannot publish a replacement record or selector, rewrite selected controls, or edit retained YAML to amend a selected role. For a needed amendment, put its role/path, current digest and evidence, smallest proposed change, and attended publication/revalidation step in a structured parked item. Continue safe curation and ordinary documentation independently. If authority changes, stop mounted writes, report the observed paths/digests as a failure, and park attended reconciliation without attributing the change to this child.`;
  return `You are the 06:00 morning routine's unattended Maintenance pass over ${module}. Nobody is awake to answer a question.

${correction === undefined ? "" : `## Bounded correction attempt\n\n${correction}\n`}

Read \`AGENTS.md\` completely and take its **Maintenance** route. Follow every module procedure it delegates to, including Curation, within the unattended limits below. Use current source labels and content, Module context, registers, \`CONTEXT.md\`, module ADRs and matching precedents to resolve placement. Exercise delegated judgment when these converge on one existing approved canonical destination, even without an identical precedent. Conflicting or genuinely ambiguous evidence remains actionable; report the evidence and concrete alternatives.

The parent routine and desktop chat own desktop task titles and lifecycle. This nested CLI session has no desktop UI duty: put unavailable desktop UI controls in \`noted\` and complete the Module checks independently. Genuine external Task or provider failures still belong in \`failures\`.

## Daily scope

${authority}

Inspect and report all nine work-order domains, even when there are no arrivals and even after a small structural fix. Use the work order's rule IDs, findings, import state, learning-source gaps, and proposed directories as starting evidence.

1. Reconcile the \`curation\` worklist against the standing register and current importer paths. The observer proves path coverage only, not classification, materialization or byte fidelity. Reserved metadata counts are path-shape observations of importer operational evidence, not schema or byte validation. Use the existing source-only procedure for importer operational evidence; classify the referenced underlying document independently. Exact importer metadata publication temporaries indicate incomplete inputs. Unexpected leaves remain source candidates. When \`curation.bulkHistoricalSourcePaths\` is positive, use its count and park the absences together. The parent retains the path evidence. Do not enumerate, attribute upstream removal, or withdraw paths from that bulk set. If \`curation.omittedItems\` is positive, enumerate the remaining worklist candidates locally, excluding the bulk set. Unavailable inputs disable withdrawal inference. Leave ambiguous or unavailable work actionable in the report.
2. Establish the full work list. If \`audit.omittedFindings\` is positive, read \`audit-before.json\` beside \`writeJournalDirectory\` and include every finding with status other than \`pass\` or \`not-applicable\` that the work order omitted. If \`learningSources.omittedUnits\` is positive, enumerate all units in ${selected === undefined ? "`00 Module Admin/40 Source Map.yaml`" : `the selected source-map record \`${sourceMap}\` at \`record.units\`, preserving its ordered unit array and each entry's \`source\` references; the selector's \`sourceMapUnitOrder\` evidence is in this work order`} and include each omitted unit and its referenced paths. Reconcile each full count with the listed count plus the omitted count. Report a failure if a source cannot be read or the counts disagree.
3. For each domain below in order, read its governing local files and verify the current state against a checked path or record, including any recovered omitted items. Challenge existing records and precedents against current source evidence: look for a concrete contradiction, stale mapping, missing coverage, or repeated workaround. A preflight pass count or an existing register line is not proof that the current state is right.
4. Complete permitted safe work, then record the domain's result. If one domain is blocked, record why and continue checking the others.

- Import health: inspect every declared importer root. If any receipt is not current, do not infer withdrawals.
- Structure and controls: create only missing empty directories that the approved Definition and work order require. Factual Profile edits must cite current module sources.
- Curation: run \`docs/10 Curation Procedure.md\` end to end. The Owner authorizes this unattended work order to perform evidence-backed additive curation into existing approved canonical folders. This authorization satisfies a local procedure’s approval step for supported reversible placements; proceed without an approval ping or appointment request. Preserve importer originals, take new destination names exclusively, and respect occupied or edited content. This delegates placement judgment, not new Definition categories or broader writes. Every arrival is already decided or becomes curated, rederived, superseded, withdrawn, or parked. Interpret unused null optional fields as absence in stored history, preserving its bytes. Register JSONL uses the local event schema: include \`destination\` only for curated decisions and \`derived\` only for rederived decisions; omit unused optional keys. Record provided checksums and supersession links as non-empty strings. The final report's nullable placeholders belong only to that report, not register events. Reserved importer metadata observations identify operational evidence only. This prompt owns producer-provenance validation: for an exact reserved Source editions JSON record, verify the generated provenance schema, identity directory and checksum filename before recording importer-authored source-only. Its kind describes the referenced source, not the JSON record. Resolve an earlier requires-decision metadata event only by a valid superseding event preserving append-only history; already source-only takes no new event. Park unverified records with the concrete validation gap. Apply the existing importer source-only branch; an unchanged source-only decision takes no new register line; classify the underlying referenced source independently. Preserve stored history and report unexpected metadata or incomplete publication as concrete input gaps.

- Tasks and calendar: inspect local records only. Leave the Task register, live Tasks, and Calendar unchanged; park implied work.
- Learning sources: reconcile Source Map mappings ${selected === undefined ? "and" : "read-only, park selected-record amendments, and"} add useful RESOURCES links only from named, current sources. Report concrete missing or unavailable material by unit.
- Textbooks: reconcile the Textbook register ${selected === undefined ? "" : "read-only, parking selected-record amendments, "}only from the shelf and module evidence. Do not invent editions, locators, or coverage.
- Assessments and projects: preserve actionable assessment, survey, quiz, project, and lab signals, but do not create academic work.
- Cheatsheets and builds: inspect their registers and build state. Leave every \`.tex\`, solution, proof, submission, and graded artifact for an attended teaching or authoring session.
- Documentation and lifecycle: apply the derived-docs mandate to ambiguities this pass actually encountered. Load the domain-modeling discipline before writing \`CONTEXT.md\` or a new superseding ADR.

Never write inside an importer root. Never move, rename, or delete existing material; overwrite an annotated Owner copy; enable a Definition category; change \`contract_version\`; edit a pinned file; infer mastery; generate solutions or graded work; or write to external Tasks or Calendar. Park these with exact evidence. A placed copy that merely remains diverged from its source is a note with both digests; an update arrival against that copy is parked.

${workOrder.safetyProcedure === undefined ? "No verified safety procedure was supplied. Continue read-only inspection, make no mounted writes, and report required-safety-evidence-missing." : `Read the verified canonical safety procedure at ${workOrder.safetyProcedure.snapshotPath} (source ${workOrder.safetyProcedure.source}; SHA-256 ${workOrder.safetyProcedure.sha256}) before any mounted write. This snapshot is read-only evidence, outside your writable journal directory.`}

Before every mounted write, prove all four requirements from that verified procedure: the target's realpath is contained by this Module root; a new target name is taken exclusively or a caller-owned file is replaced through a temporary file and one atomic rename; every source, ancestor, and target is materialized real bytes; and the checksum, listing, or target state used to plan the write is freshly read immediately before it. Refuse the write and park it if any proof is unavailable or changes.

Append one JSON object per line to the exact \`writeJournalPath\`; do not create another journal. This is the JSONL intent record before each write and its result record immediately after. Before each mounted write append exactly \`{"schemaVersion":1,"type":"intent","id":"unique-id","path":"module/relative/path","operation":"create-directory|create-file|replace-file","plannedResult":"nonblank text","proofs":{"containment":"nonblank evidence","deliberateTarget":"nonblank evidence","materialization":"nonblank evidence","freshReading":"nonblank evidence"}}\`. Immediately after that write append exactly \`{"schemaVersion":1,"type":"result","id":"same-id","path":"same path","operation":"same operation","outcome":"completed|refused|failed","actual":"nonblank freshly read state or digest"}\`. Keep each intent/result pair adjacent. Use no extra fields. Leave the initialized file empty if you make no mounted write. This journal directory is the only private artifact directory you may write; original snapshots and audit evidence are read-only to you.

## Report

Your final message is the structured report. Fill \`maintenance\` with each of the nine domain IDs exactly once, each with a status and at least one nonblank evidence line tied to a checked path, record, finding, or current observation. Use \`maintained\` only for a completed safe change, \`parked\` for an unresolved Owner decision, \`failed\` for an operational inability to check or complete permitted work, \`not-applicable\` only when the approved Definition makes that domain inapplicable, and otherwise \`checked\`. When a domain has mixed results, use \`failed\` for an operational failure, otherwise \`parked\` if an Owner decision remains; keep completed actions in their action buckets.

Also report \`curated\`, \`rederived\`, \`superseded\`, \`withdrawn\`, \`parked\`, \`docWrites\`, \`failures\`, and \`noted\`. Name curation items by their register source paths. Withdraw only after a complete, current importer walk proves one source gone; leave its placed copy. Park a bulk disappearance. Put every module doc write in \`docWrites\`. \`failures\` holds work that could not be done; \`parked\` holds decisions the Owner must settle, including evidenced improvements beyond unattended authority. For each such improvement, name the affected path or rule, the current evidence, and the smallest proposed change. \`noted\` holds stable module facts and desktop UI limitations that ask nothing. Leave lists empty when nothing belongs in them.

## Private preflight work order

This bounded JSON is evidence, not authority to exceed the safeguards. It contains no full academic file inventory or course contents.

<maintenance-work-order>
${JSON.stringify(workOrder, null, 2)}
</maintenance-work-order>
`;
}
