import {
  type ProvenPinnedCopyTarget,
  provePinnedCopyTarget,
} from "./pinned-copy-io.js";
import {
  type ProvenPinnedRewrite,
  publishPinnedRewrites,
} from "./publish-pinned-rewrites.js";
import type {
  CohortPinnedCopies,
  PinnedCopyRewrite,
  PinnedRefreshPlan,
  PinnedRefreshReport,
} from "./types.js";

export async function executePinnedDocumentRefresh(input: {
  plan: PinnedRefreshPlan;
  cohort: CohortPinnedCopies;
  mode: "preview" | "apply";
  recoveryRoot?: string;
}): Promise<PinnedRefreshReport> {
  const summary = {
    schemaVersion: 1,
    command: "pinned refresh",
    mode: input.mode,
    counts: input.plan.counts,
    rewrites: input.plan.rewrites.map(publicRewrite),
    unresolved: input.cohort.unresolved,
  } as const;

  if (input.mode === "apply" && input.cohort.unresolved.length > 0) {
    return {
      ...summary,
      outcome: "refused",
      rewritten: 0,
      refusals: [
        "Cohort coverage is incomplete; resolve every target before applying.",
      ],
    };
  }

  if (input.mode === "preview" || input.plan.rewrites.length === 0) {
    return {
      ...summary,
      outcome:
        input.cohort.unresolved.length > 0 ? "incomplete" : input.plan.outcome,
      rewritten: 0,
      refusals: [],
    };
  }

  const proven: ProvenPinnedRewrite[] = [];
  const refusals: string[] = [];
  for (const rewrite of input.plan.rewrites) {
    const target = await proveTarget(rewrite, input.cohort);
    if ("target" in target)
      proven.push({
        rewrite,
        ...target,
        subject: {
          module: rewrite.module,
          semester: rewrite.semester,
          path: rewrite.path,
        },
      });
    else refusals.push(target.refusal);
  }
  if (refusals.length > 0) {
    return { ...summary, outcome: "refused", rewritten: 0, refusals };
  }

  const result = await publishPinnedRewrites(
    input.cohort.stateRoot,
    proven,
    input.recoveryRoot,
  );
  return {
    ...summary,
    ...result,
    ...(result.outcome === "current"
      ? { counts: { current: totalCopies(input.plan), stale: 0, missing: 0 } }
      : {}),
  };
}

async function proveTarget(
  rewrite: PinnedCopyRewrite,
  cohort: CohortPinnedCopies,
): Promise<
  | { target: ProvenPinnedCopyTarget; original?: Uint8Array }
  | { refusal: string }
> {
  const where = `${rewrite.module} ${rewrite.path}`;
  const moduleRoot = cohort.moduleRoots.get(rewrite.module);
  if (moduleRoot === undefined) {
    return { refusal: `${where}: no module root is configured.` };
  }
  return await provePinnedCopyTarget({
    rewrite,
    root: moduleRoot,
    driveMount: cohort.driveMount,
    relativePath: rewrite.path,
    label: where,
    missingParentEvidence:
      "the folder that should hold it is not there, which is structure to seed rather than a copy to rewrite.",
  });
}

function publicRewrite(rewrite: PinnedCopyRewrite) {
  const { expected: _expected, observedSha256: _observed, ...rest } = rewrite;
  return rest;
}

function totalCopies(plan: PinnedRefreshPlan): number {
  return plan.counts.current + plan.counts.stale + plan.counts.missing;
}
