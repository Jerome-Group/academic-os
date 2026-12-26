import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { requireActiveResearchProject } from "../config/index.js";
import { firstDifference } from "../conformance/first-difference.js";
import type { ResearchProjectControls } from "../conformance/index.js";
import type { ResearchProjectContract } from "../conformance/research-project-contract.js";
import { renderResearchProjectTemplate } from "../conformance/research-project-control-paths.js";
import { researchProjectSharedControlPaths } from "../contract/research-project-structure.js";
import { assertNoMountedPublication } from "../mounted/replace-mounted-file.js";
import type { ResolvedConfiguredResearchProjectRoots } from "../mounted/resolve-configured-research-project-roots.js";
import {
  type ProvenPinnedCopyTarget,
  provePinnedCopyTarget,
} from "./pinned-copy-io.js";
import {
  type ProvenPinnedRewrite,
  publishPinnedRewrites,
} from "./publish-pinned-rewrites.js";
import type { PinnedCopyState, PinnedRefreshOutcome } from "./types.js";

export interface ResearchSharedControlRewrite {
  project: string;
  path: string;
  state: Exclude<PinnedCopyState, "current">;
  evidence: string;
  observedSha256: string | null;
  expected: string;
}

export interface ResearchSharedControlRefreshPlan {
  outcome: PinnedCopyState;
  counts: Record<PinnedCopyState, number>;
  rewrites: ResearchSharedControlRewrite[];
}

export interface ResearchSharedControlRefreshReport {
  schemaVersion: 1;
  command: "pinned refresh";
  target: { kind: "research-project"; key: string };
  mode: "preview" | "apply";
  outcome: PinnedRefreshOutcome;
  counts: Record<PinnedCopyState, number>;
  rewrites: Array<
    Omit<ResearchSharedControlRewrite, "expected" | "observedSha256">
  >;
  unresolved: [];
  rewritten: number;
  refusals: string[];
  journal?: string;
}

export function planResearchSharedControlRefresh(input: {
  contract: ResearchProjectContract;
  projectKey: string;
  projectFolder: string;
  controls: ResearchProjectControls;
}): ResearchSharedControlRefreshPlan {
  const counts: Record<PinnedCopyState, number> = {
    current: 0,
    stale: 0,
    missing: 0,
  };
  const rewrites: ResearchSharedControlRewrite[] = [];
  for (const path of researchProjectSharedControlPaths) {
    const template = input.contract.seedFiles[path];
    if (template === undefined) {
      throw new Error(`Research shared-control seed is missing: ${path}.`);
    }
    const expected = renderResearchProjectTemplate(
      template,
      input.projectFolder,
    );
    const copy = input.controls.sharedControls?.[path];
    const state =
      copy === undefined ? "missing" : copy === expected ? "current" : "stale";
    counts[state] += 1;
    if (state === "current") continue;
    rewrites.push({
      project: input.projectKey,
      path,
      state,
      evidence:
        copy === undefined
          ? `No readable copy exists at ${path}.`
          : `Shared control differs from its generalized seed at ${firstDifference(copy, expected)}.`,
      observedSha256: copy === undefined ? null : sha256(copy),
      expected,
    });
  }
  return {
    outcome:
      counts.missing > 0 ? "missing" : counts.stale > 0 ? "stale" : "current",
    counts,
    rewrites,
  };
}

export async function executeResearchSharedControlRefresh(input: {
  readPlan(): Promise<ResearchSharedControlRefreshPlan>;
  target: ResolvedConfiguredResearchProjectRoots;
  mode: "preview" | "apply";
  recoveryRoot?: string;
}): Promise<ResearchSharedControlRefreshReport> {
  if (input.mode === "apply")
    requireActiveResearchProject(input.target.project);
  const context = {
    schemaVersion: 1,
    command: "pinned refresh",
    target: { kind: "research-project", key: input.target.project.key },
    mode: input.mode,
    unresolved: [] as [],
  } as const;
  try {
    for (const path of researchProjectSharedControlPaths)
      await assertNoMountedPublication(join(input.target.projectRoot, path));
  } catch (error) {
    return {
      ...context,
      outcome: "refused",
      counts: { current: 0, stale: 0, missing: 0 },
      rewrites: [],
      rewritten: 0,
      refusals: [error instanceof Error ? error.message : String(error)],
    };
  }
  const plan = await input.readPlan();
  const summary = {
    ...context,
    counts: plan.counts,
    rewrites: plan.rewrites.map(publicRewrite),
  };
  if (input.mode === "preview" || plan.rewrites.length === 0) {
    return {
      ...summary,
      outcome: plan.outcome,
      rewritten: 0,
      refusals: [],
    };
  }

  const proven: ProvenPinnedRewrite[] = [];
  const refusals: string[] = [];
  for (const rewrite of plan.rewrites) {
    const result = await proveResearchTarget(rewrite, input.target);
    if ("target" in result)
      proven.push({
        rewrite,
        ...result,
        subject: { researchProject: rewrite.project, path: rewrite.path },
      });
    else refusals.push(result.refusal);
  }
  if (refusals.length > 0) {
    return { ...summary, outcome: "refused", rewritten: 0, refusals };
  }

  const result = await publishPinnedRewrites(
    input.target.stateRoot,
    proven,
    input.recoveryRoot,
  );
  return {
    ...summary,
    ...result,
    ...(result.outcome === "current"
      ? {
          counts: {
            current: plan.counts.current + plan.rewrites.length,
            stale: 0,
            missing: 0,
          },
        }
      : {}),
  };
}

async function proveResearchTarget(
  rewrite: ResearchSharedControlRewrite,
  target: ResolvedConfiguredResearchProjectRoots,
): Promise<
  | { target: ProvenPinnedCopyTarget; original?: Uint8Array }
  | { refusal: string }
> {
  return await provePinnedCopyTarget({
    rewrite,
    root: target.projectRoot,
    driveMount: target.driveMount,
    relativePath: rewrite.path,
    label: `${rewrite.project} ${rewrite.path}`,
    missingParentEvidence:
      "the parent folder is absent; seed structure before refreshing controls.",
  });
}

function publicRewrite(rewrite: ResearchSharedControlRewrite) {
  const { expected: _expected, observedSha256: _observed, ...rest } = rewrite;
  return rest;
}
