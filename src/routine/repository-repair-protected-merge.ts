import { isRecord } from "../conformance/value-shape.js";
import { digest } from "../controls/canonical-json.js";
import type {
  RepositoryHostedCheck,
  RepositoryPullRequestState,
  RepositoryRequiredCheck,
} from "./repository-repair-types.js";

const repositoryName = "Jerome-Group/academic-os";
const githubHost = "github.com";
export const repairRepository = `${githubHost}/${repositoryName}`;
const repositoryApi = `repos/${repositoryName}`;
const baseBranch = "main";
const mainApi = `${repositoryApi}/branches/${baseBranch}`;
const activeRulesApi = `${repositoryApi}/rules/branches/${baseBranch}?per_page=100`;
const graphQuery = `query($number: Int!) {
  repository(owner: "Jerome-Group", name: "academic-os") {
    nameWithOwner
    pullRequest(number: $number) {
      number headRefOid baseRefOid baseRefName headRefName state
      isCrossRepository mergeStateStatus
      reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { isResolved } }
    }
  }
}`;
const mergeMethods = new Set(["merge", "squash", "rebase"]);
const supportedBranchRules = new Set([
  "creation",
  "deletion",
  "non_fast_forward",
  "required_linear_history",
]);

type GitHub = (args: string[]) => Promise<string>;

export async function observeProtectedRepairPullRequest(
  gh: GitHub,
  number: number,
): Promise<RepositoryPullRequestState | undefined> {
  if (!Number.isSafeInteger(number) || number < 1) return undefined;
  const read = async (args: string[]): Promise<unknown> =>
    JSON.parse(await gh([...args, "--hostname", githubHost]));
  const pages = (endpoint: string) =>
    read(["api", endpoint, "--paginate", "--slurp"]);
  const pullRequest = () =>
    read([
      "api",
      "graphql",
      "-f",
      `query=${graphQuery}`,
      "-F",
      `number=${number}`,
    ]).then((value) => parsePullRequest(value, number));
  const main = () => read(["api", mainApi]).then(parseProtectedBase);

  const before = await pullRequest();
  if (
    !before.open ||
    !before.owned ||
    !before.ready ||
    before.unresolvedThreads
  )
    return { ...before, protection: null, checks: [] };

  const protectedBase = await main();
  if (protectedBase !== before.base) return undefined;
  const effectiveRules = await pages(activeRulesApi);
  const requiredChecks = parseEffectiveRules(effectiveRules);
  const checks: RepositoryHostedCheck[] = [];
  if (requiredChecks.length > 0) {
    const ref = `${repositoryApi}/commits/${before.head}`;
    const runs = await pages(`${ref}/check-runs?filter=latest&per_page=100`);
    const statuses = await pages(`${ref}/status?per_page=100`);
    checks.push(
      ...readCheckRows(runs, "check_runs", before.head).map(parseCheckRun),
      ...readCheckRows(statuses, "statuses", before.head).map((row) =>
        parseCommitStatus(row, before.head),
      ),
    );
  }

  const rulesSha256 = digest(effectiveRules);
  if (digest(await pages(activeRulesApi)) !== rulesSha256) return undefined;
  const after = await pullRequest();
  if (
    after.head !== before.head ||
    after.base !== protectedBase ||
    (await main()) !== protectedBase
  )
    return undefined;
  return {
    ...after,
    checks,
    protection: { base: protectedBase, rulesSha256, requiredChecks },
  };
}

function parseProtectedBase(value: unknown): string {
  if (
    !isRecord(value) ||
    value.name !== baseBranch ||
    value.protected !== true ||
    !isRecord(value.protection) ||
    value.protection.enabled !== false ||
    !isRecord(value.commit) ||
    !isCommit(value.commit.sha)
  )
    throw invalidObservation();
  return value.commit.sha;
}

function parsePullRequest(value: unknown, number: number) {
  const data = isRecord(value) && value.errors === undefined && value.data;
  const repository = isRecord(data) && data.repository;
  const pr = isRecord(repository) && repository.pullRequest;
  if (
    !isRecord(repository) ||
    repository.nameWithOwner !== repositoryName ||
    !isRecord(pr) ||
    pr.number !== number ||
    pr.baseRefName !== baseBranch ||
    !isCommit(pr.headRefOid) ||
    !isCommit(pr.baseRefOid) ||
    typeof pr.headRefName !== "string" ||
    typeof pr.isCrossRepository !== "boolean" ||
    typeof pr.state !== "string" ||
    typeof pr.mergeStateStatus !== "string" ||
    !isRecord(pr.reviewThreads)
  )
    throw invalidObservation();
  const { nodes, pageInfo } = pr.reviewThreads;
  if (
    !Array.isArray(nodes) ||
    nodes.length > 100 ||
    !isRecord(pageInfo) ||
    typeof pageInfo.hasNextPage !== "boolean" ||
    nodes.some(
      (node) => !isRecord(node) || typeof node.isResolved !== "boolean",
    )
  )
    throw invalidObservation();
  return {
    head: pr.headRefOid,
    base: pr.baseRefOid,
    open: pr.state === "OPEN",
    owned:
      !pr.isCrossRepository && pr.headRefName.startsWith("codex/daily-repair-"),
    ready: pr.mergeStateStatus === "CLEAN",
    unresolvedThreads: pageInfo.hasNextPage
      ? 1
      : nodes.filter((node) => node.isResolved === false).length,
  };
}

function parseEffectiveRules(value: unknown): RepositoryRequiredCheck[] {
  if (
    !boundedPages(value) ||
    value.some((page) => !Array.isArray(page) || page.length > 100)
  )
    throw invalidObservation();
  const required = new Map<string, RepositoryRequiredCheck>();
  let protectedPullRequest = false;
  for (const rule of value.flat()) {
    if (!isRecord(rule) || typeof rule.type !== "string")
      throw invalidObservation();
    if (supportedBranchRules.has(rule.type)) {
      if (rule.parameters !== undefined && rule.parameters !== null)
        throw invalidObservation();
      continue;
    }
    const parameters = rule.parameters;
    if (!isRecord(parameters)) throw invalidObservation();
    switch (rule.type) {
      case "pull_request": {
        const methods = parameters.allowed_merge_methods;
        if (
          parameters.required_review_thread_resolution !== true ||
          !Array.isArray(methods) ||
          !methods.includes("squash") ||
          methods.some((method) => !mergeMethods.has(method)) ||
          !Number.isSafeInteger(parameters.required_approving_review_count) ||
          typeof parameters.required_approving_review_count !== "number" ||
          parameters.required_approving_review_count < 0 ||
          parameters.required_approving_review_count > 10 ||
          [
            "dismiss_stale_reviews_on_push",
            "require_code_owner_review",
            "require_last_push_approval",
            "require_extra_approval_for_unattributed_changes",
          ].some(
            (key) =>
              parameters[key] !== undefined &&
              typeof parameters[key] !== "boolean",
          ) ||
          (parameters.required_reviewers !== undefined &&
            (!Array.isArray(parameters.required_reviewers) ||
              parameters.required_reviewers.length > 0))
        )
          throw invalidObservation();
        protectedPullRequest = true;
        break;
      }
      case "required_status_checks": {
        const checks = parameters.required_status_checks;
        if (
          parameters.strict_required_status_checks_policy !== true ||
          (parameters.do_not_enforce_on_create !== undefined &&
            typeof parameters.do_not_enforce_on_create !== "boolean") ||
          !Array.isArray(checks) ||
          checks.length === 0 ||
          checks.length > 100
        )
          throw invalidObservation();
        for (const check of checks) {
          if (
            !isRecord(check) ||
            !isCheckName(check.context) ||
            (check.integration_id !== undefined &&
              !positiveInteger(check.integration_id))
          )
            throw invalidObservation();
          const integrationId = check.integration_id ?? null;
          const requirement = { name: check.context, integrationId };
          required.set(JSON.stringify(requirement), requirement);
        }
        break;
      }
      default:
        throw invalidObservation();
    }
  }
  if (!protectedPullRequest || required.size > 100) throw invalidObservation();
  return [...required.values()];
}

function readCheckRows(
  value: unknown,
  field: "check_runs" | "statuses",
  head: string,
) {
  if (!boundedPages(value)) throw invalidObservation();
  const rows: Record<string, unknown>[] = [];
  const ids = new Set<number>();
  let expected: number | undefined;
  for (const page of value) {
    if (
      !isRecord(page) ||
      typeof page.total_count !== "number" ||
      !Number.isSafeInteger(page.total_count) ||
      page.total_count < 0 ||
      page.total_count > 1_000 ||
      (field === "statuses" && page.sha !== head)
    )
      throw invalidObservation();
    const items = page[field];
    if (!Array.isArray(items) || items.length > 100) throw invalidObservation();
    expected ??= page.total_count;
    if (page.total_count !== expected) throw invalidObservation();
    for (const row of items) {
      if (
        !isRecord(row) ||
        !positiveInteger(row.id) ||
        ids.has(row.id) ||
        (field === "check_runs" && row.head_sha !== head)
      )
        throw invalidObservation();
      ids.add(row.id);
      rows.push(row);
    }
  }
  if (rows.length !== expected) throw invalidObservation();
  return rows;
}

function parseCheckRun(row: Record<string, unknown>): RepositoryHostedCheck {
  const integrationId =
    isRecord(row.app) && positiveInteger(row.app.id) ? row.app.id : null;
  if (
    !isCheckName(row.name) ||
    !isCommit(row.head_sha) ||
    typeof row.status !== "string" ||
    (row.conclusion !== null && typeof row.conclusion !== "string") ||
    (row.app !== null && integrationId === null)
  )
    throw invalidObservation();
  return {
    kind: "run",
    name: row.name,
    head: row.head_sha,
    integrationId,
    state:
      row.status === "completed" && row.conclusion === "success"
        ? "SUCCESS"
        : "INCOMPLETE",
  };
}

function parseCommitStatus(
  row: Record<string, unknown>,
  head: string,
): RepositoryHostedCheck {
  if (!isCheckName(row.context) || typeof row.state !== "string")
    throw invalidObservation();
  return {
    kind: "status",
    name: row.context,
    head,
    integrationId: null,
    state: row.state === "success" ? "SUCCESS" : "INCOMPLETE",
  };
}

function boundedPages(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 10;
}

function positiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isCommit(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{40}$/u.test(value);
}

function isCheckName(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 255 &&
    value.trim() === value &&
    value.length > 0
  );
}

function invalidObservation() {
  return new Error("Protected merge observation unavailable.");
}
