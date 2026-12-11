import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { observeProtectedRepairPullRequest } from "../../src/routine/repository-repair-protected-merge.js";
import { createRepositoryRepairPorts } from "../../src/routine/repository-repair-adapters.js";
import { repositoryMergeReady } from "../../src/routine/repository-repair.js";

const repo = "Jerome-Group/academic-os";
const number = 23;
const head = "a".repeat(40);
const base = "b".repeat(40);
const check = "conformance / check";
const extraCheck = "new check";
const ref = `repos/${repo}/commits/${head}`;
const rulePath = `repos/${repo}/rules/branches/main?per_page=100`;
const rules = [
  { type: "deletion" },
  { type: "required_linear_history" },
  {
    type: "pull_request",
    parameters: {
      allowed_merge_methods: ["squash"],
      required_review_thread_resolution: true,
      required_approving_review_count: 0,
    },
  },
  { type: "non_fast_forward" },
  {
    type: "required_status_checks",
    parameters: {
      do_not_enforce_on_create: false,
      strict_required_status_checks_policy: true,
      required_status_checks: [{ context: check }],
    },
  },
];

function statusRule(...names: string[]) {
  return {
    type: "required_status_checks",
    parameters: {
      do_not_enforce_on_create: false,
      strict_required_status_checks_policy: true,
      required_status_checks: names.map((context) => ({ context })),
    },
  };
}

function run(name = check, id = 1) {
  return {
    id,
    name,
    head_sha: head,
    status: "completed",
    conclusion: "success",
    app: { id: 15368 },
  };
}

function pullRequest() {
  return {
    number,
    headRefOid: head,
    baseRefOid: base,
    baseRefName: "main",
    headRefName: "codex/daily-repair-fixture",
    state: "OPEN",
    isCrossRepository: false,
    mergeStateStatus: "CLEAN",
    reviewThreads: {
      pageInfo: { hasNextPage: false },
      nodes: [{ isResolved: true }],
    },
  };
}

function graph(pr = pullRequest()) {
  return { data: { repository: { nameWithOwner: repo, pullRequest: pr } } };
}

function fixture() {
  const requestLog: string[][] = [];
  const values: Record<string, unknown[]> = {
    graphql: [graph(), graph()],
    [`repos/${repo}/branches/main`]: [
      {
        name: "main",
        protected: true,
        protection: { enabled: false },
        commit: { sha: base },
      },
      {
        name: "main",
        protected: true,
        protection: { enabled: false },
        commit: { sha: base },
      },
    ],
    [rulePath]: [[rules], [rules]],
    [`${ref}/check-runs?filter=latest&per_page=100`]: [
      [{ total_count: 1, check_runs: [run()] }],
    ],
    [`${ref}/status?per_page=100`]: [
      [{ sha: head, total_count: 0, statuses: [] }],
    ],
  };
  const gh = async (args: string[]) => {
    requestLog.push(args);
    assert.equal(args[0], "api");
    const path = args[1];
    assert.ok(path && path in values);
    assert.deepEqual(args.slice(-2), ["--hostname", "github.com"]);
    if (path === "graphql") {
      const query = args[3] ?? "";
      assert.match(
        query,
        /repository\(owner: "Jerome-Group", name: "academic-os"\)/u,
      );
      assert.equal(
        (query.match(/\{/gu) ?? []).length,
        (query.match(/\}/gu) ?? []).length,
      );
      assert.match(query, /\n\}\s*$/u);
      assert.equal(args[5], `number=${number}`);
    } else if (path.includes("?")) {
      assert.deepEqual(args.slice(2, 4), ["--paginate", "--slurp"]);
    }
    const response = values[path]?.shift();
    if (response === undefined) throw new Error("provider unavailable");
    return JSON.stringify(response);
  };
  return { gh, requestLog, values };
}

test("a required hosted check run admits its exact protected head", async () => {
  const { gh, requestLog } = fixture();
  const state = await observeProtectedRepairPullRequest(gh, number);
  assert.ok(state);
  assert.deepEqual(state.protection?.requiredChecks, [
    { name: check, integrationId: null },
  ]);
  assert.equal(state.protection?.base, base);
  assert.match(state.protection?.rulesSha256 ?? "", /^[0-9a-f]{64}$/u);
  assert.equal(repositoryMergeReady(state, head, base), true);
  assert.deepEqual(
    requestLog.map((args) => args[1]),
    [
      "graphql",
      `repos/${repo}/branches/main`,
      rulePath,
      `${ref}/check-runs?filter=latest&per_page=100`,
      `${ref}/status?per_page=100`,
      rulePath,
      "graphql",
      `repos/${repo}/branches/main`,
    ],
  );
});

test("protected squash with no hosted contexts observes exact head and base without status APIs", async () => {
  const { gh, requestLog, values } = fixture();
  const localRules = rules.slice(0, -1);
  values[rulePath] = [[localRules], [localRules]];
  const state = await observeProtectedRepairPullRequest(gh, number);
  assert.ok(state);
  assert.deepEqual(state.protection?.requiredChecks, []);
  assert.equal(repositoryMergeReady(state, head, base), true);
  assert.deepEqual(
    requestLog.map((args) => args[1]),
    [
      "graphql",
      `repos/${repo}/branches/main`,
      rulePath,
      rulePath,
      "graphql",
      `repos/${repo}/branches/main`,
    ],
  );
});

test("strict native local status admits only success on the current head", async (t) => {
  const context = "local-verification";
  for (const status of ["success", "pending", "failure"]) {
    await t.test(status, async () => {
      const { gh, values } = fixture();
      const localRules = [...rules.slice(0, -1), statusRule(context)];
      values[rulePath] = [[localRules], [localRules]];
      values[`${ref}/check-runs?filter=latest&per_page=100`] = [
        [{ total_count: 0, check_runs: [] }],
      ];
      values[`${ref}/status?per_page=100`] = [
        [
          {
            sha: head,
            total_count: 1,
            statuses: [{ id: 1, context, state: status }],
          },
        ],
      ];
      const state = await observeProtectedRepairPullRequest(gh, number);
      assert.ok(state);
      assert.equal(
        repositoryMergeReady(state, head, base),
        status === "success",
      );
    });
  }
});

test("added effective check from another page requires independent success", async (t) => {
  for (const supplied of [false, true]) {
    await t.test(supplied ? "both pass" : "added context absent", async () => {
      const { gh, values } = fixture();
      const policy = [rules, [statusRule(extraCheck)]];
      values[rulePath] = [policy, policy];
      if (supplied) {
        values[`${ref}/check-runs?filter=latest&per_page=100`] = [
          [
            { total_count: 2, check_runs: [run()] },
            { total_count: 2, check_runs: [run(extraCheck, 2)] },
          ],
        ];
      }
      const state = await observeProtectedRepairPullRequest(gh, number);
      assert.ok(state);
      assert.equal(repositoryMergeReady(state, head, base), supplied);
    });
  }
});

test("current checks require exact head, success, and the expected integration", async (t) => {
  for (const [name, results, status, expected, source] of [
    ["missing", [], [], false, undefined],
    ["skipped", [{ ...run(), conclusion: "skipped" }], [], false, undefined],
    [
      "not complete",
      [{ ...run(), status: "queued", conclusion: null }],
      [],
      false,
      undefined,
    ],
    [
      "legacy status",
      [],
      [{ id: 1, context: check, state: "success" }],
      true,
      undefined,
    ],
    [
      "status conflict",
      [run()],
      [{ id: 1, context: check, state: "failure" }],
      false,
      undefined,
    ],
    ["expected integration success", [run()], [], true, 15368],
    ["wrong integration", [run()], [], false, 9],
    [
      "unproven legacy integration",
      [run()],
      [{ id: 1, context: check, state: "success" }],
      false,
      15368,
    ],
  ] as const) {
    await t.test(name, async () => {
      const { gh, values } = fixture();
      values[`${ref}/check-runs?filter=latest&per_page=100`] = [
        [{ total_count: results.length, check_runs: results }],
      ];
      values[`${ref}/status?per_page=100`] = [
        [{ sha: head, total_count: status.length, statuses: status }],
      ];
      if (source !== undefined) {
        const policy = [
          [
            ...rules.slice(0, -1),
            {
              type: "required_status_checks",
              parameters: {
                strict_required_status_checks_policy: true,
                required_status_checks: [
                  { context: check, integration_id: source },
                ],
              },
            },
          ],
        ];
        values[rulePath] = [policy, policy];
      }
      const state = await observeProtectedRepairPullRequest(gh, number);
      assert.ok(state);
      assert.equal(repositoryMergeReady(state, head, base), expected);
    });
  }
  const f = fixture();
  f.values[`${ref}/check-runs?filter=latest&per_page=100`] = [
    [{ total_count: 1, check_runs: [{ ...run(), head_sha: "c".repeat(40) }] }],
  ];
  await assert.rejects(
    observeProtectedRepairPullRequest(f.gh, number),
    /Protected merge observation unavailable/u,
  );
});

test("unsupported, missing, loose and incomplete policies refuse", async (t) => {
  for (const [name, value] of [
    ["empty policy", [[]]],
    ["empty declared status rule", [[...rules.slice(0, -1), statusRule()]]],
    ["unknown rule", [[...rules, { type: "merge_queue" }]]],
    [
      "loose status checks",
      [
        [
          ...rules.slice(0, -1),
          {
            ...statusRule(check),
            parameters: {
              ...statusRule(check).parameters,
              strict_required_status_checks_policy: false,
            },
          },
        ],
      ],
    ],
    [
      "invalid parameters",
      [[...rules, { type: "required_status_checks", parameters: null }]],
    ],
    [
      "no required conversation resolution",
      [rules.filter(({ type }) => type !== "pull_request")],
    ],
    ["invalid pagination envelope", rules],
  ] as const) {
    await t.test(name, async () => {
      const { gh, values } = fixture();
      values[rulePath] = [value];
      await assert.rejects(
        observeProtectedRepairPullRequest(gh, number),
        /Protected merge observation unavailable/u,
      );
    });
  }
  const f = fixture();
  f.values[`${ref}/check-runs?filter=latest&per_page=100`] = [
    [{ total_count: 2, check_runs: [run()] }],
  ];
  await assert.rejects(
    observeProtectedRepairPullRequest(f.gh, number),
    /Protected merge observation unavailable/u,
  );
});

test("stacked or unavailable classic protection refuses incomplete effective policy", async (t) => {
  for (const [name, protection] of [
    ["classic rules enabled", { enabled: true }],
    ["classic protection missing", undefined],
    ["classic enablement is malformed", { enabled: "false" }],
  ] as const) {
    await t.test(name, async () => {
      const f = fixture();
      f.values[`repos/${repo}/branches/main`] = [
        { name: "main", protected: true, commit: { sha: base }, protection },
      ];
      await assert.rejects(
        observeProtectedRepairPullRequest(f.gh, number),
        /Protected merge observation unavailable/u,
      );
      assert.equal(f.requestLog.length, 2);
    });
  }
});
test("policy drift, exact base drift, remote head drift and unresolved conversations withhold merge", async () => {
  const rulesChange = fixture();
  rulesChange.values[rulePath] = [
    [rules],
    [[...rules, statusRule(extraCheck)]],
  ];
  assert.equal(
    await observeProtectedRepairPullRequest(rulesChange.gh, number),
    undefined,
  );

  const baseChange = fixture();
  const baseResponses = baseChange.values[`repos/${repo}/branches/main`];
  assert.ok(baseResponses);
  baseResponses[1] = {
    name: "main",
    protected: true,
    protection: { enabled: false },
    commit: { sha: "c".repeat(40) },
  };
  assert.equal(
    await observeProtectedRepairPullRequest(baseChange.gh, number),
    undefined,
  );

  const changedClassic = fixture();
  const classicResponses = changedClassic.values[`repos/${repo}/branches/main`];
  assert.ok(classicResponses);
  classicResponses[1] = {
    name: "main",
    protected: true,
    protection: { enabled: true },
    commit: { sha: base },
  };
  await assert.rejects(
    observeProtectedRepairPullRequest(changedClassic.gh, number),
    /Protected merge observation unavailable/u,
  );

  const headChange = fixture();
  headChange.values.graphql = [
    graph(),
    graph({ ...pullRequest(), headRefOid: "c".repeat(40) }),
  ];
  assert.equal(
    await observeProtectedRepairPullRequest(headChange.gh, number),
    undefined,
  );

  const f = fixture();
  const pr = pullRequest();
  pr.reviewThreads.nodes = [{ isResolved: false }];
  f.values.graphql = [graph(pr)];
  const unresolved = await observeProtectedRepairPullRequest(f.gh, number);
  assert.ok(unresolved);
  assert.equal(repositoryMergeReady(unresolved, head, base), false);
  assert.equal(f.requestLog.length, 1);

  const partial = fixture();
  partial.values.graphql = [
    graph(),
    graph({
      ...pr,
      reviewThreads: { pageInfo: { hasNextPage: true }, nodes: [] },
    }),
  ];
  const incomplete = await observeProtectedRepairPullRequest(
    partial.gh,
    number,
  );
  assert.ok(incomplete);
  assert.equal(repositoryMergeReady(incomplete, head, base), false);
});

test("compiled production ports use exact GitHub metadata and fail closed on provider refusal", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "protected-repair-fixture-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const ghPath = join(root, "gh");
  const responsePath = join(root, "responses.json");
  const requestPath = join(root, "requests.jsonl");
  await writeFile(
    ghPath,
    `#!${process.execPath}
    const { readFileSync, appendFileSync, writeFileSync } = require("node:fs");
    const input = process.argv.slice(2);
    appendFileSync(${JSON.stringify(requestPath)}, JSON.stringify(input) + "\\n");
    if (input[0] !== "api" || input.at(-2) !== "--hostname" || input.at(-1) !== "github.com") process.exit(2);
    const path = ${JSON.stringify(responsePath)};
    const data = JSON.parse(readFileSync(path, "utf8"));
    const response = data[input[1]]?.shift();
    if (response === undefined) process.exit(1);
    writeFileSync(path, JSON.stringify(data));
    process.stdout.write(JSON.stringify(response));
  `,
  );
  await chmod(ghPath, 0o700);
  const ports = createRepositoryRepairPorts({
    repositoryRoot: root,
    privateStateRoot: root,
    codexPath: process.execPath,
    ghPath,
  });
  const good = fixture();
  await writeFile(responsePath, JSON.stringify(good.values));
  const admitted = await ports.pullRequest(number);
  assert.ok(admitted);
  assert.equal(repositoryMergeReady(admitted, head, base), true);
  const stopped = fixture();
  stopped.values[rulePath] = [];
  await writeFile(responsePath, JSON.stringify(stopped.values));
  assert.equal(await ports.pullRequest(number), undefined);
  const requests = (await readFile(requestPath, "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(requests.length, 11);
  assert.equal(requests.at(-1)[1], rulePath);
  assert.ok(requests.every((args) => args[0] === "api"));
});
