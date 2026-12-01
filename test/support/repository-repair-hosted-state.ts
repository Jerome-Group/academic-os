import type { RepositoryPullRequestState } from "../../src/routine/repository-repair-types.js";

export function conformanceReady(
  head: string,
  base: string,
): RepositoryPullRequestState {
  const name = "conformance / check";
  return {
    head,
    base,
    open: true,
    owned: true,
    ready: true,
    unresolvedThreads: 0,
    protection: {
      base,
      rulesSha256: "b".repeat(64),
      requiredChecks: [{ name, integrationId: null }],
    },
    checks: [
      { name, head, kind: "run", integrationId: null, state: "SUCCESS" },
    ],
  };
}
