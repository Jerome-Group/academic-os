import { lstat, realpath } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { digest, sha256 } from "../../controls/canonical-json.js";
import type { Evidence } from "../../controls/generated/module-data-1.js";
import { isContainedBy } from "../../mounted/is-contained-by.js";
import {
  configuredRecordTarget,
  type RecordRequest,
} from "../activate-module-records.js";
import {
  activationRootIdentity,
  recordSnapshot,
  type SourceAssertion,
} from "../record-activation-snapshot.js";
import { readContextTransitionPlan } from "./candidate.js";
import {
  observeTransitionGraph,
  observeTransitionHead,
} from "./context-transition-graph.js";
import type { ModuleContextTransitionPlan } from "./generated/module-context-transition-plan-1.js";
import { proposeContextRecords } from "./propose-context-records.js";

type Proposal = Extract<
  Awaited<ReturnType<typeof proposeContextRecords>>,
  { outcome: "proposed" }
>;
type Graph = Extract<
  Awaited<ReturnType<typeof observeTransitionGraph>>,
  { kind: "checked" }
>["read"];

function refuse(code: string) {
  return { schemaVersion: 1, outcome: "refused" as const, code };
}

function addsUnreviewedSupersession(
  records: readonly { id: string; supersedes: readonly { id: string }[] }[],
  proposedIds: ReadonlySet<string> | ReadonlyMap<string, string>,
) {
  return records.some(
    ({ id, supersedes }) =>
      !proposedIds.has(id) &&
      supersedes.some((item) => proposedIds.has(item.id)),
  );
}

function checkRecords(
  graph: Graph,
  proposal: Proposal,
  plan: ModuleContextTransitionPlan,
) {
  const controls = graph.controls.map(({ value }) => value);
  const definition = controls.find(
    (value) => "role" in value && value.role === "definition",
  );
  const offering = definition?.offering;
  const source = proposal.base.selector.identity;
  if (
    offering?.academicYear.kind !== "known" ||
    offering.academicYear.value !== source.academicYear ||
    offering.semester.kind !== "known" ||
    offering.semester.value !== source.semester
  )
    return "destination-offering-mismatch";
  const terms = controls.find(
    (value) => "role" in value && value.role === "terms",
  );
  const decisions = controls.find(
    (value) => "role" in value && value.role === "decisions",
  );
  if (!terms || !decisions) return "destination-graph";
  const proposedTerms = proposal.records.terms.record.terms;
  const termById = new Map(terms.entries.map((term) => [term.id, term]));
  for (const term of proposedTerms) {
    const destination = termById.get(term.id);
    if (!destination || digest(destination) !== digest(term))
      return "destination-term-mismatch";
  }
  const accepted = new Map(
    plan.acceptedDecisions.map(({ id, sha256 }) => [id, sha256]),
  );
  const expected = proposal.records.decisions.record.decisions;
  if (
    accepted.size !== expected.length ||
    accepted.size !== plan.acceptedDecisions.length
  )
    return "decision-plan-mismatch";
  const decisionById = new Map(
    decisions.entries.map((decision) => [decision.id, decision]),
  );
  for (const decision of expected) {
    if (
      decision.scope.subjects.some(
        (subject) =>
          subject.startsWith("module:") && subject !== graph.shape.head.module,
      )
    )
      return "decision-scope-mismatch";
    const destination = decisionById.get(decision.id);
    const sha = digest({ ...decision, status: "accepted" });
    if (accepted.get(decision.id) !== sha) return "decision-plan-mismatch";
    if (!destination || digest(destination) !== sha)
      return "destination-decision-mismatch";
  }
  if (
    addsUnreviewedSupersession(
      terms.entries,
      new Set(proposedTerms.map(({ id }) => id)),
    ) ||
    addsUnreviewedSupersession(decisions.entries, accepted)
  )
    return "unreviewed-supersession";
  return undefined;
}

async function readRetainedOriginal(
  root: string,
  evidence: Evidence | undefined,
  expected: { sha256: string; byteLength?: number },
  observed: Map<string, SourceAssertion>,
) {
  const locator = evidence?.locator;
  if (
    !evidence ||
    locator?.kind !== "retained-original" ||
    locator.path !== `.academic-os/retained-inputs/${expected.sha256}` ||
    locator.byteSha256 !== expected.sha256 ||
    (expected.byteLength !== undefined &&
      locator.byteLength !== expected.byteLength) ||
    (evidence.content.kind === "known" &&
      evidence.content.value !== expected.sha256)
  )
    return undefined;
  const {
    files: [file],
    assertions: [assertion],
  } = await recordSnapshot(root, [locator.path]);
  if (
    file?.kind !== "file" ||
    !assertion ||
    file.bytes.byteLength !== locator.byteLength ||
    sha256(file.bytes) !== expected.sha256
  )
    return undefined;
  const prior = observed.get(assertion.path);
  if (prior && !isDeepStrictEqual(prior, assertion)) return undefined;
  observed.set(assertion.path, assertion);
  return file.bytes;
}

async function checkArchives(
  root: string,
  graph: Graph,
  proposal: Proposal,
  plan: ModuleContextTransitionPlan,
  observed: Map<string, SourceAssertion>,
) {
  const evidence = graph.controls
    .map(({ value }) => value)
    .find((value) => "role" in value && value.role === "evidence");
  if (!evidence) return "destination-graph";
  const byId = new Map(evidence.entries.map((entry) => [entry.id, entry]));
  const whole = plan.originals.context;
  const authority = plan.originals.selector;
  const originalRecords = Object.values(plan.originals.records).filter(
    (id) => id !== null,
  );
  const ids = [
    whole,
    authority,
    ...originalRecords,
    ...proposal.evidence.map(({ id }) => id),
  ];
  if (new Set(ids).size !== ids.length) return "duplicate-archive-evidence";

  const source = await readRetainedOriginal(
    root,
    byId.get(whole),
    proposal.source,
    observed,
  );
  if (!source) return "context-archive-mismatch";
  if (
    !(await readRetainedOriginal(
      root,
      byId.get(authority),
      {
        sha256: proposal.base.selectorSha256,
      },
      observed,
    ))
  )
    return "selector-archive-mismatch";
  const roles = [
    "definition",
    "source-map",
    "task-register",
    "textbook-register",
  ] as const;
  for (const role of roles) {
    const sha = proposal.base.selector.records[role];
    const id = plan.originals.records[role];
    if (sha === null && id === null) continue;
    if (
      sha === null ||
      id === null ||
      !(await readRetainedOriginal(
        root,
        byId.get(id),
        { sha256: sha },
        observed,
      ))
    )
      return "record-archive-mismatch";
  }
  for (const { id, startByte, endByte } of proposal.evidence) {
    const interval = source.subarray(startByte, endByte);
    if (
      !(await readRetainedOriginal(
        root,
        byId.get(id),
        {
          sha256: sha256(interval),
          byteLength: interval.byteLength,
        },
        observed,
      ))
    )
      return "context-range-mismatch";
  }
  return undefined;
}

export async function checkContextTransition(
  input: RecordRequest & {
    candidatePath: string;
    destinationRoot: string;
    planPath: string;
  },
) {
  const read = await readContextTransitionPlan(input.planPath);
  if (read.kind !== "read") return refuse(`transition-plan-${read.kind}`);
  const plan = read.value;
  const target = await configuredRecordTarget(input);
  const sourceIdentity = await activationRootIdentity(target.moduleRoot);
  const proposal = await proposeContextRecords(input);
  if (proposal.outcome !== "proposed") return proposal;
  if (proposal.proposalSha256 !== plan.proposalSha256)
    return refuse("stale-context-proposal");

  const root = resolve(input.destinationRoot);
  const metadata = await lstat(root).catch(() => undefined);
  if (
    !metadata?.isDirectory() ||
    metadata.uid !== process.getuid?.() ||
    (metadata.mode & 0o777) !== 0o700 ||
    (await realpath(root)) !== root ||
    basename(root) !== target.module ||
    isContainedBy(target.driveMount, root) ||
    isContainedBy(root, target.driveMount)
  )
    return refuse("unsafe-transition-destination");
  const head = await observeTransitionHead(root);
  if (!head || sha256(head.file.bytes) !== plan.destinationHeadSha256)
    return refuse("destination-head-mismatch");
  const graph = await observeTransitionGraph(root, target.module, head);
  if (!graph) return refuse("destination-graph");
  if (graph.kind === "refused")
    return { ...refuse("destination-graph"), diagnostics: graph.diagnostics };

  const archives = new Map<string, SourceAssertion>();
  const difference =
    checkRecords(graph.read, proposal, plan) ??
    (await checkArchives(root, graph.read, proposal, plan, archives));
  if (difference !== undefined) return refuse(difference);
  const current = await proposeContextRecords(input);
  if (
    current.outcome !== "proposed" ||
    current.proposalSha256 !== plan.proposalSha256 ||
    !isDeepStrictEqual(await configuredRecordTarget(input), target) ||
    !isDeepStrictEqual(
      await activationRootIdentity(target.moduleRoot),
      sourceIdentity,
    )
  )
    return refuse("stale-context-proposal");
  for (const assertion of [...graph.assertions, ...archives.values()]) {
    const {
      assertions: [observed],
    } = await recordSnapshot(root, [assertion.path]);
    if (!isDeepStrictEqual(observed, assertion))
      return refuse("destination-input-changed");
  }
  const currentHead = await observeTransitionHead(root);
  const currentRoot = await lstat(root);
  if (
    currentRoot.dev !== metadata.dev ||
    currentRoot.ino !== metadata.ino ||
    currentRoot.mode !== metadata.mode ||
    currentRoot.uid !== metadata.uid ||
    !currentHead ||
    !isDeepStrictEqual(currentHead.assertions, head.assertions)
  )
    return refuse("destination-head-mismatch");
  return {
    schemaVersion: 1,
    kind: "module-context-transition-check",
    outcome: "checked" as const,
    authority: "unadmitted" as const,
    planSha256: digest(plan),
    proposalSha256: plan.proposalSha256,
    destinationHeadSha256: plan.destinationHeadSha256,
  };
}
