import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { sha256Bytes } from "../../src/checksum.js";
import { readControlDocument } from "../../src/conformance/control-document.js";
import {
  encodeCanonicalJson,
  sha256,
} from "../../src/controls/canonical-json.js";
import {
  codexSessionArguments,
  createCodexModuleSession,
  MODULE_PASS_SCHEMA,
  MORNING_SESSION_AUDIT_AFTER_FILENAME,
  MORNING_SESSION_AUDIT_BEFORE_FILENAME,
  MORNING_SESSION_MODEL,
  MORNING_SESSION_ORIGINAL_CONTROLS_DIRECTORY,
  MORNING_SESSION_REASONING_EFFORT,
  MORNING_SESSION_SANDBOX,
  MORNING_SESSION_VALIDATED_OUTCOME_FILENAME,
  MORNING_SESSION_WORK_ORDER_FILENAME,
  MORNING_SESSION_WRITE_JOURNAL_DIRECTORY,
  sessionSpawnOptions,
  WRITE_JOURNAL_FILENAME,
} from "../../src/routine/index.js";
import { verifyMaintenanceControlAuthority } from "../../src/routine/maintenance-control-authority.js";
import { renderPublicMorningReport } from "../../src/routine/render-public-morning-report.js";
import { learningWorkspacePaths } from "../fixtures/learning-workspace.js";
import { syntheticMaintenanceCoverage } from "../fixtures/maintenance-coverage.js";
import {
  moduleControlContents,
  validModuleControls,
} from "../fixtures/module-controls.js";
import { universalPaths } from "../fixtures/universal-structure.js";

const arguments_ = codexSessionArguments({
  prompt: "the morning's prompt",
  schemaPath: "/state/routine/sessions/2026-08-23/AB1234/result-schema.json",
  resultPath: "/state/routine/sessions/2026-08-23/AB1234/result.json",
  writeJournalDirectory:
    "/state/routine/sessions/2026-08-23/AB1234/write-journal",
});

function flagValue(flag: string): string | undefined {
  return arguments_[arguments_.indexOf(flag) + 1];
}

function developerAssignment(arguments_: readonly string[]): string {
  const prefix = "developer_instructions=";
  const override = arguments_.find((argument) => argument.startsWith(prefix));
  assert.ok(override);
  const assignment: unknown = JSON.parse(override.slice(prefix.length));
  assert.ok(typeof assignment === "string");
  return assignment;
}

describe("the Codex invocation a module pass runs under", () => {
  it("runs headless, on the named model at the named effort", () => {
    assert.equal(arguments_[0], "exec");
    assert.equal(MORNING_SESSION_MODEL, "gpt-6-luna");
    assert.equal(MORNING_SESSION_REASONING_EFFORT, "max");
    assert.ok(
      arguments_.includes("--model") &&
        arguments_[arguments_.indexOf("--model") + 1] === MORNING_SESSION_MODEL,
    );
    assert.ok(
      arguments_.some(
        (argument) =>
          argument ===
          `model_reasoning_effort="${MORNING_SESSION_REASONING_EFFORT}"`,
      ),
    );
  });

  // The pass runs from a LaunchAgent, whose PATH holds none of the tools a Codex installation ships
  // beside its binary. Both unsupervised mornings searched with `command not found: rg` in every
  // module because this environment was built and never handed to the spawn, and the prompt had
  // already been sharpened to stop a pass reporting that as a failure — so nothing said so.
  it("searches with the tools shipped beside the Codex binary", () => {
    const options = sessionSpawnOptions({
      codexPath: "/Applications/ChatGPT.app/Contents/Resources/codex",
      moduleRoot: "/mount/Modules/Y2S1/AB1234",
    });
    const path = options.env.PATH ?? "";
    assert.equal(
      path.split(delimiter)[0],
      "/Applications/ChatGPT.app/Contents/Resources",
    );
    assert.ok(
      path.split(delimiter).length > 1,
      "the machine's own PATH is kept behind it, not replaced.",
    );
  });

  // Stdin closed rather than inherited: `codex exec` reads it, and an open pipe with nothing coming
  // holds the session — and behind it, the rest of the cohort — until the timeout.
  it("runs in the module folder, with stdin closed and an owned process group", () => {
    const options = sessionSpawnOptions({
      codexPath: "/Applications/ChatGPT.app/Contents/Resources/codex",
      moduleRoot: "/mount/Modules/Y2S1/AB1234",
    });
    assert.equal(options.cwd, "/mount/Modules/Y2S1/AB1234");
    assert.deepEqual(options.stdio, ["ignore", "pipe", "pipe"]);
    assert.equal(options.detached, true);
  });

  it("gets the module folder to write in and nothing wider", () => {
    assert.equal(MORNING_SESSION_SANDBOX, "workspace-write");
    assert.equal(flagValue("--sandbox"), MORNING_SESSION_SANDBOX);
    assert.equal(
      flagValue("--add-dir"),
      "/state/routine/sessions/2026-08-23/AB1234/write-journal",
    );
  });

  // Which buckets the schema demands is `module-pass-buckets.test.ts`'s question, held there against
  // every other copy of the list at once.
  it("has the harness enforce the report's shape and write it down", () => {
    assert.equal(
      flagValue("--output-schema"),
      "/state/routine/sessions/2026-08-23/AB1234/result-schema.json",
    );
    assert.equal(
      flagValue("--output-last-message"),
      "/state/routine/sessions/2026-08-23/AB1234/result.json",
    );
  });

  it("names every property in `required`, which structured-output mode insists on", () => {
    const unsatisfied: string[] = [];
    const walk = (node: unknown, path: string): void => {
      if (typeof node !== "object" || node === null) return;
      const schema = node as Record<string, unknown>;
      if (schema.type === "object" && typeof schema.properties === "object") {
        const properties = Object.keys(
          schema.properties as Record<string, unknown>,
        );
        const required = Array.isArray(schema.required) ? schema.required : [];
        for (const property of properties) {
          if (!required.includes(property)) {
            unsatisfied.push(`${path}.${property}`);
          }
        }
      }
      for (const [key, value] of Object.entries(schema)) {
        walk(value, `${path}.${key}`);
      }
    };

    walk(JSON.parse(JSON.stringify(MODULE_PASS_SCHEMA)), "schema");

    assert.deepEqual(
      unsatisfied,
      [],
      "an optional field is offered as null and listed in `required`, never omitted",
    );
  });

  it("demands of the harness exactly what the parser demands, so neither can accept what the other refuses", () => {
    const schema = JSON.parse(JSON.stringify(MODULE_PASS_SCHEMA));

    // Structured-output mode requires every property to be listed, so an absent destination is
    // offered as null rather than omitted.
    assert.deepEqual(schema.properties.superseded.items.required, [
      "item",
      "destination",
    ]);
    assert.deepEqual(
      schema.properties.superseded.items.properties.destination.type,
      ["string", "null"],
    );
    assert.deepEqual(schema.properties.curated.items.required, [
      "item",
      "destination",
    ]);
    const nonEmptyFields: Array<[string, string]> = [
      ["curated", "item"],
      ["curated", "destination"],
      ["parked", "evidence"],
      ["docWrites", "summary"],
      ["failures", "message"],
      ["noted", "item"],
      ["noted", "note"],
    ];
    for (const [bucket, field] of nonEmptyFields) {
      assert.equal(
        schema.properties[bucket].items.properties[field].minLength,
        1,
        `${bucket}.${field} must refuse the empty string`,
      );
    }
  });

  it("supplies the complete assignment once and starts the Module pass", () => {
    assert.ok(arguments_.includes("--skip-git-repo-check"));
    assert.ok(
      developerAssignment(arguments_).startsWith("the morning's prompt"),
    );
    assert.equal(
      arguments_.filter((argument) => argument.includes("the morning's prompt"))
        .length,
      1,
    );
    assert.equal(
      arguments_.at(-1),
      "Run the assigned Module Maintenance pass and return its structured report.",
    );
  });

  it("avoids sending a second copy of a large work order", () => {
    const prompt = JSON.stringify({
      findings: Array.from({ length: 100 }, (_, index) => ({
        ruleId: "fixture-rule",
        evidence: `Synthetic evidence for maintained finding ${index}`,
      })),
    });
    const args = codexSessionArguments({
      prompt,
      schemaPath: "/state/result-schema.json",
      resultPath: "/state/result.json",
      writeJournalDirectory: "/state/write-journal",
    });
    assert.ok(developerAssignment(args).startsWith(prompt));
    const oldPayload = [...args.slice(0, -1), prompt];
    const argumentBytes = (values: string[]) =>
      values.reduce((sum, value) => sum + Buffer.byteLength(value) + 1, 0);
    assert.equal(
      argumentBytes(oldPayload) - argumentBytes(args),
      Buffer.byteLength(prompt) - Buffer.byteLength(args.at(-1) ?? ""),
    );
    assert.ok(argumentBytes(args) < argumentBytes(oldPayload) * 0.65);
  });
});

const temporaryRoots: string[] = [];
afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("the module maintenance session", () => {
  it("persists before evidence and exact controls, inlines a full work order, then audits the result", async () => {
    const { config, moduleRoot, stateRoot } = await maintenanceFixture();
    const sourceMapPath = join(
      moduleRoot,
      "00 Module Admin",
      "40 Source Map.yaml",
    );
    const originalSourceMap = await readFile(sourceMapPath);
    let invoked = false;
    let clockCalls = 0;
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () =>
        new Date(
          clockCalls++ === 0
            ? "2026-08-22T22:00:00.000Z"
            : "2026-08-22T22:10:00.000Z",
        ),
      runner: async ({ arguments: arguments_, moduleRoot: cwd }) => {
        invoked = true;
        assert.equal(cwd, await realpath(moduleRoot));
        const resultPath =
          arguments_[arguments_.indexOf("--output-last-message") + 1];
        assert.ok(resultPath);
        const artifacts = dirname(resultPath);
        const workOrder = JSON.parse(
          await readFile(
            join(artifacts, MORNING_SESSION_WORK_ORDER_FILENAME),
            "utf8",
          ),
        ) as {
          observedAt: string;
          domains: Array<{ domain: string }>;
          audit: { proposedDirectories: string[] };
          imports: { roots: Array<{ status: string }> };
          writeJournalDirectory: string;
          writeJournalPath: string;
        };
        assert.equal(workOrder.observedAt, "2026-08-22T22:00:00.000Z");
        assert.equal(workOrder.imports.roots[0]?.status, "current");
        assert.equal(
          workOrder.domains.length,
          syntheticMaintenanceCoverage().length,
        );
        assert.equal(
          workOrder.writeJournalDirectory,
          join(artifacts, MORNING_SESSION_WRITE_JOURNAL_DIRECTORY),
        );
        assert.equal(
          workOrder.writeJournalPath,
          join(
            artifacts,
            MORNING_SESSION_WRITE_JOURNAL_DIRECTORY,
            "operations.jsonl",
          ),
        );
        assert.ok(
          workOrder.audit.proposedDirectories.includes(
            "30 Assessments/10 Quizzes",
          ),
        );
        await readFile(
          join(artifacts, MORNING_SESSION_AUDIT_BEFORE_FILENAME),
          "utf8",
        );
        assert.deepEqual(
          await readFile(
            join(
              artifacts,
              MORNING_SESSION_ORIGINAL_CONTROLS_DIRECTORY,
              "00 Module Admin",
              "40 Source Map.yaml",
            ),
          ),
          originalSourceMap,
        );
        const instructions = developerAssignment(arguments_);
        const contextConfig = arguments_.indexOf(
          "features.context_management=false",
        );
        assert.ok(contextConfig > 0);
        assert.equal(arguments_[contextConfig - 1], "--config");
        assert.match(instructions, /<maintenance-work-order>/u);
        assert.match(instructions, /"learningSources"/u);
        assert.match(instructions, /"documentation-lifecycle"/u);
        assert.doesNotMatch(
          arguments_.at(-1) ?? "",
          /<maintenance-work-order>/u,
        );
        assert.match(
          instructions,
          /Register JSONL uses the local event schema/u,
        );
        assert.match(instructions, /omit unused optional keys/u);
        assert.match(
          instructions,
          /null optional fields as absence in stored history/u,
        );
        assert.match(
          instructions,
          /nullable placeholders belong only to that report/u,
        );
        assert.match(
          instructions,
          /path-shape observations of importer operational evidence/u,
        );
        assert.match(
          instructions,
          /Apply the existing importer source-only branch/u,
        );
        assert.match(
          instructions,
          /classify the underlying referenced source independently/u,
        );
        assert.match(instructions, /Preserve stored history/u);
        assert.match(
          instructions,
          /Unexpected leaves remain source candidates/u,
        );
        assert.match(
          instructions,
          /This prompt owns producer-provenance validation/u,
        );
        assert.match(instructions, /verify the generated provenance schema/u);
        assert.match(
          instructions,
          /valid superseding event preserving append-only history/u,
        );
        assert.match(instructions, /already source-only takes no new event/u);
        assert.match(
          instructions,
          /Owner authorizes this unattended work order/u,
        );
        assert.match(instructions, /even without an identical precedent/u);
        assert.match(
          instructions,
          /proceed without an approval ping or appointment request/u,
        );
        assert.match(
          instructions,
          /new Definition categories or broader writes/u,
        );
        for (const path of [
          join(artifacts, MORNING_SESSION_WORK_ORDER_FILENAME),
          join(artifacts, "result-schema.json"),
          workOrder.writeJournalPath,
          workOrder.writeJournalDirectory,
          resultPath,
        ])
          assert.ok(instructions.includes(path), path);
        assert.match(instructions, /after context compaction/u);
        assert.match(instructions, /local shell filesystem tools/u);
        assert.match(
          instructions,
          /Never use application-backend or context-window tools/u,
        );
        assert.match(instructions, /do not repeat completed writes/u);
        assert.match(
          instructions,
          /bounded inventories and targeted excerpts/u,
        );
        assert.match(
          instructions,
          /Never read, search or replay session\.log/u,
        );
        assert.match(instructions, /Codex transcripts or chat history/u);
        assert.match(instructions, /Never write inside an importer root/u);
        assert.match(instructions, /write to external Tasks or Calendar/u);
        assert.equal(
          arguments_[arguments_.indexOf("--sandbox") + 1],
          "workspace-write",
        );
        assert.equal(
          arguments_[arguments_.indexOf("--add-dir") + 1],
          workOrder.writeJournalDirectory,
        );
        assert.equal(
          arguments_[arguments_.indexOf("--output-schema") + 1],
          join(artifacts, "result-schema.json"),
        );
        assert.equal(
          arguments_[arguments_.indexOf("--model") + 1],
          MORNING_SESSION_MODEL,
        );
        assert.ok(
          arguments_.includes(
            `model_reasoning_effort="${MORNING_SESSION_REASONING_EFFORT}"`,
          ),
        );
        assert.ok(!instructions.includes(join(artifacts, "session.log")));

        await mkdir(join(moduleRoot, "30 Assessments", "10 Quizzes"));
        await writeSuccessfulJournal(
          join(
            artifacts,
            MORNING_SESSION_WRITE_JOURNAL_DIRECTORY,
            WRITE_JOURNAL_FILENAME,
          ),
          "30 Assessments/10 Quizzes",
          "create-directory",
        );
        await writeFile(
          resultPath,
          `${JSON.stringify({
            maintenance: syntheticMaintenanceCoverage(),
            curated: [
              {
                item: "NTULearn/synthetic.pdf",
                destination:
                  "10 Learning Materials/10 Lecture Materials/synthetic.pdf",
              },
            ],
            rederived: [],
            superseded: [],
            withdrawn: [],
            parked: [],
            docWrites: [],
            failures: [],
            noted: [],
          })}\n`,
        );
        return 0;
      },
    });

    const result = await session.run({ semester: "Y2S1", module: "MH2100" });

    assert.equal(invoked, true);
    assert.equal(result.curated.length, 1, JSON.stringify(result.failures));
    assert.equal(
      result.failures.some(({ code }) => code === "import-status-noncurrent"),
      false,
    );
    const after = JSON.parse(
      await readFile(
        join(result.artifacts, MORNING_SESSION_AUDIT_AFTER_FILENAME),
        "utf8",
      ),
    ) as {
      observedAt: string;
      comparison: { resolved: Array<{ path: string }> };
    };
    assert.equal(after.observedAt, "2026-08-22T22:10:00.000Z");
    assert.ok(
      after.comparison.resolved.some(
        ({ path }) => path === "30 Assessments/10 Quizzes",
      ),
    );
    assert.ok(
      result.artifacts.startsWith(
        join(
          stateRoot,
          "routine",
          "sessions",
          "2026-08-23",
          "MH2100",
          "attempt-",
        ),
      ),
    );
  });

  it("continues maintenance but raises a machine failure for a stale importer", async () => {
    const { config, moduleRoot } = await maintenanceFixture();
    await writeFile(
      join(moduleRoot, "NTULearn", "Sync status.json"),
      JSON.stringify({
        schemaVersion: 1,
        producer: "ntulearn",
        status: "complete",
        startedAt: "2026-08-19T21:00:00.000Z",
        finishedAt: "2026-08-19T21:05:00.000Z",
        lastSuccessfulAt: "2026-08-19T21:05:00.000Z",
        counts: {
          downloaded: 0,
          skipped: 0,
          markdown: 0,
          uncopied: 0,
          failures: 0,
        },
        unread: [],
      }),
    );
    let invoked = false;
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () => new Date("2026-08-22T22:00:00.000Z"),
      runner: async ({ arguments: arguments_ }) => {
        invoked = true;
        const prompt = developerAssignment(arguments_);
        assert.match(prompt, /"status": "stale"/u);
        assert.match(prompt, /do not infer withdrawals/u);
        const resultPath =
          arguments_[arguments_.indexOf("--output-last-message") + 1];
        assert.ok(resultPath);
        await writeFile(
          resultPath,
          JSON.stringify({
            maintenance: syntheticMaintenanceCoverage(),
            curated: [],
            rederived: [],
            superseded: [],
            withdrawn: [],
            parked: [],
            docWrites: [],
            failures: [],
            noted: [],
          }),
        );
        return 0;
      },
    });

    const result = await session.run({ semester: "Y2S1", module: "MH2100" });

    assert.equal(invoked, true);
    assert.ok(
      result.failures.some(({ code }) => code === "import-status-noncurrent"),
    );
    assert.equal(
      result.maintenance.length,
      syntheticMaintenanceCoverage().length,
    );
  });

  it("keeps each same-day attempt's own original control bytes", async () => {
    const { config, moduleRoot } = await maintenanceFixture();
    const sourceMapPath = join(
      moduleRoot,
      "00 Module Admin",
      "40 Source Map.yaml",
    );
    const bomContents = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      await readFile(sourceMapPath),
    ]);
    await writeFile(sourceMapPath, bomContents);
    const firstContents = await readFile(sourceMapPath);
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () => new Date("2026-08-22T22:00:00.000Z"),
      runner: async ({ arguments: arguments_ }) => {
        const resultPath =
          arguments_[arguments_.indexOf("--output-last-message") + 1];
        assert.ok(resultPath);
        await writeFile(
          resultPath,
          JSON.stringify({
            maintenance: syntheticMaintenanceCoverage(),
            curated: [],
            rederived: [],
            superseded: [],
            withdrawn: [],
            parked: [],
            docWrites: [],
            failures: [],
            noted: [],
          }),
        );
        return 0;
      },
    });

    const first = await session.run({ semester: "Y2S1", module: "MH2100" });
    const secondContents = Buffer.from("units: {}\n# second attempt\n");
    await writeFile(sourceMapPath, secondContents);
    const second = await session.run({ semester: "Y2S1", module: "MH2100" });
    const snapshotPath = (artifacts: string) =>
      join(
        artifacts,
        MORNING_SESSION_ORIGINAL_CONTROLS_DIRECTORY,
        "00 Module Admin",
        "40 Source Map.yaml",
      );

    assert.notEqual(first.artifacts, second.artifacts);
    assert.deepEqual(
      await readFile(snapshotPath(first.artifacts)),
      firstContents,
    );
    assert.deepEqual(
      await readFile(snapshotPath(second.artifacts)),
      secondContents,
    );
  });

  it("runs one fresh correction attempt without a deadline and retains earlier successful buckets", async () => {
    const { config, moduleRoot, stateRoot } = await maintenanceFixture();
    await writeFile(
      join(moduleRoot, "NTULearn", "pending-during-correction.pdf"),
      "synthetic source",
    );
    let calls = 0;
    const time = [
      "2026-08-22T22:00:00.000Z",
      "2026-08-22T23:01:00.000Z",
      "2026-08-22T23:02:00.000Z",
      "2026-08-22T23:03:00.000Z",
      "2026-08-22T23:04:00.000Z",
      "2026-08-22T23:05:00.000Z",
      "2026-08-22T23:06:00.000Z",
      "2026-08-22T23:07:00.000Z",
    ];
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () => new Date(time.shift() ?? "2026-08-22T23:19:00.000Z"),
      runner: async ({ arguments: arguments_ }) => {
        calls += 1;
        const resultPath = flagFrom(arguments_, "--output-last-message");
        const artifacts = dirname(resultPath);
        if (calls === 2) {
          assert.match(
            developerAssignment(arguments_),
            /Bounded correction attempt/u,
          );
          assert.doesNotMatch(
            arguments_.at(-1) ?? "",
            /Bounded correction attempt/u,
          );
          await mkdir(join(moduleRoot, "30 Assessments", "10 Quizzes"));
          await writeSuccessfulJournal(
            join(
              artifacts,
              MORNING_SESSION_WRITE_JOURNAL_DIRECTORY,
              WRITE_JOURNAL_FILENAME,
            ),
            "30 Assessments/10 Quizzes",
            "create-directory",
          );
        }
        await writeFile(
          resultPath,
          JSON.stringify(
            passOutcome({
              noted: [
                {
                  item: `attempt-${calls}`,
                  note: `successful observation ${calls}`,
                },
              ],
            }),
          ),
        );
        return 0;
      },
    });

    const result = await session.run({ semester: "Y2S1", module: "MH2100" });

    assert.equal(calls, 2);
    assert.ok(result.failures.some(({ code }) => code === "curation-pending"));
    assert.deepEqual(
      result.noted.map(({ item }) => item),
      ["attempt-1", "attempt-2"],
    );
    assert.equal(
      result.failures.some(({ code }) => code.startsWith("post-audit-")),
      false,
    );
    const attemptRoot = join(
      stateRoot,
      "routine",
      "sessions",
      "2026-08-23",
      "MH2100",
    );
    const attempts = (await readdir(attemptRoot)).filter((name) =>
      name.startsWith("attempt-"),
    );
    assert.equal(attempts.length, 2);
    for (const attempt of attempts)
      await readFile(
        join(attemptRoot, attempt, MORNING_SESSION_VALIDATED_OUTCOME_FILENAME),
        "utf8",
      );
  });

  it("does not retry a missing write journal", async () => {
    const { config } = await maintenanceFixture();
    let calls = 0;
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () => new Date("2026-08-22T22:00:00.000Z"),
      runner: async ({ arguments: arguments_ }) => {
        calls += 1;
        const resultPath = flagFrom(arguments_, "--output-last-message");
        await rm(
          join(
            dirname(resultPath),
            MORNING_SESSION_WRITE_JOURNAL_DIRECTORY,
            WRITE_JOURNAL_FILENAME,
          ),
        );
        await writeFile(resultPath, JSON.stringify(passOutcome()));
        return 0;
      },
    });

    const result = await session.run({ semester: "Y2S1", module: "MH2100" });

    assert.equal(calls, 1);
    assert.ok(
      result.failures.some(({ code }) => code === "write-journal-unreadable"),
    );
  });

  it("rejects an observed control change omitted from an empty journal", async () => {
    const { config, moduleRoot } = await maintenanceFixture();
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () => new Date("2026-08-22T22:00:00.000Z"),
      runner: async ({ arguments: arguments_ }) => {
        await writeFile(
          join(moduleRoot, "00 Module Admin", "40 Source Map.yaml"),
          "units: {}\n# changed without journal\n",
        );
        await writeFile(
          flagFrom(arguments_, "--output-last-message"),
          JSON.stringify(passOutcome()),
        );
        return 0;
      },
    });

    const result = await session.run({ semester: "Y2S1", module: "MH2100" });

    assert.ok(
      result.failures.some(
        ({ code, message }) =>
          code === "write-journal-invalid" &&
          message.includes("00 Module Admin/40 Source Map.yaml"),
      ),
    );
  });

  it("starts correction even after the former module deadline", async () => {
    const { config } = await maintenanceFixture();
    let calls = 0;
    const time = [
      "2026-08-22T22:00:00.000Z",
      "2026-08-22T23:01:00.000Z",
      "2026-08-22T23:21:00.000Z",
      "2026-08-22T23:22:00.000Z",
    ];
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () => new Date(time.shift() ?? "2026-08-22T23:22:00.000Z"),
      runner: async ({ arguments: arguments_ }) => {
        calls += 1;
        await writeFile(
          flagFrom(arguments_, "--output-last-message"),
          JSON.stringify(passOutcome()),
        );
        return 0;
      },
    });

    const result = await session.run({ semester: "Y2S1", module: "MH2100" });

    assert.equal(calls, 2);
    assert.ok(
      result.failures.some(({ code }) => code === "post-audit-residual"),
    );
  });

  it("salvages a written report and independently audits after the runner rejects", async () => {
    const { config, moduleRoot } = await maintenanceFixture();
    const session = createCodexModuleSession({
      config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      clock: () => new Date("2026-08-22T22:00:00.000Z"),
      runner: async ({ arguments: arguments_ }) => {
        const resultPath = flagFrom(arguments_, "--output-last-message");
        const artifacts = dirname(resultPath);
        const target = "00 Module Admin/40 Source Map.yaml";
        await writeFile(join(moduleRoot, target), "units: {}\n# salvaged\n");
        await writeSuccessfulJournal(
          join(
            artifacts,
            MORNING_SESSION_WRITE_JOURNAL_DIRECTORY,
            WRITE_JOURNAL_FILENAME,
          ),
          target,
          "replace-file",
        );
        await writeFile(
          resultPath,
          JSON.stringify(
            passOutcome({
              docWrites: [{ file: target, summary: "source map refreshed" }],
            }),
          ),
        );
        throw new Error("synthetic timeout after output");
      },
    });

    const result = await session.run({ semester: "Y2S1", module: "MH2100" });

    assert.equal(result.docWrites.length, 1);
    assert.ok(
      result.failures.some(({ code }) => code === "session-runner-failed"),
    );
    await readFile(
      join(result.artifacts, MORNING_SESSION_AUDIT_AFTER_FILENAME),
      "utf8",
    );
    await readFile(
      join(result.artifacts, MORNING_SESSION_VALIDATED_OUTCOME_FILENAME),
      "utf8",
    );
  });
});

function flagFrom(arguments_: string[], flag: string): string {
  const value = arguments_[arguments_.indexOf(flag) + 1];
  assert.ok(value);
  return value;
}

function passOutcome(
  overrides: Partial<ReturnType<typeof passOutcomeBase>> = {},
): ReturnType<typeof passOutcomeBase> {
  return { ...passOutcomeBase(), ...overrides };
}

function passOutcomeBase() {
  return {
    maintenance: syntheticMaintenanceCoverage(),
    curated: [] as Array<{ item: string; destination: string }>,
    rederived: [] as Array<{ item: string; derived: string[] }>,
    superseded: [] as Array<{ item: string; destination?: string }>,
    withdrawn: [] as Array<{ item: string; evidence: string }>,
    parked: [] as Array<{ item: string; reason: string; evidence: string }>,
    docWrites: [] as Array<{ file: string; summary: string }>,
    failures: [] as Array<{ code: string; message: string }>,
    noted: [] as Array<{ item: string; note: string }>,
  };
}

async function selectedMaintenanceFixture() {
  const fixture = await maintenanceFixture();
  const legacy = validModuleControls();
  assert.ok(legacy.definition);
  const definition = readControlDocument(legacy.definition);
  assert.ok("value" in definition);
  const record = async (kind: string, value: unknown) => {
    const bytes = Buffer.concat([
      encodeCanonicalJson({ schemaVersion: 1, kind, record: value }),
      Buffer.from("\n"),
    ]);
    const digest = sha256(bytes);
    const path = `.academic-os/module-records/${kind}/${digest}.json`;
    await mkdir(dirname(join(fixture.moduleRoot, path)), { recursive: true });
    await writeFile(join(fixture.moduleRoot, path), bytes);
    return { digest, path, bytes };
  };
  const def = await record("definition", definition.value);
  const map = await record("source-map", {
    units: Array.from({ length: 51 }, (_, index) => ({
      unit: `Selected ${index}`,
      source: {
        topics: [`Topic ${index}`],
        lectures: [],
        textbook: [],
        tutorials: [],
      },
    })),
  });
  const selectorPath = "00 Module Admin/01 Module Records.json";
  const selector = Buffer.concat([
    encodeCanonicalJson({
      schemaVersion: 1,
      kind: "module-record-selector",
      identity: { code: "MH2100", academicYear: "2026-2027", semester: 1 },
      records: {
        definition: def.digest,
        "source-map": map.digest,
        "task-register": null,
        "textbook-register": null,
      },
    }),
    Buffer.from("\n"),
  ]);
  await writeFile(join(fixture.moduleRoot, selectorPath), selector);
  await writeFile(
    join(fixture.moduleRoot, "00 Module Admin/40 Source Map.yaml"),
    "stale: retained YAML is not authority\n",
  );
  return { ...fixture, def, map, selector, selectorPath };
}

it("dispatches selected maintenance with authority-bound overflow and journal-safe ordinary documentation", async () => {
  const fixture = await selectedMaintenanceFixture();
  let launches = 0;
  const session = createCodexModuleSession({
    config: fixture.config,
    codexPath: "/synthetic/codex",
    date: "2026-08-23",
    clock: () => new Date("2026-08-22T22:00:00Z"),
    runner: async ({ arguments: argv }) => {
      launches += 1;
      const prompt = developerAssignment(argv);
      assert.match(prompt, /Selected Module records govern/u);
      assert.match(prompt, new RegExp(fixture.map.digest));
      assert.match(prompt, /record.units/u);
      assert.match(prompt, /ordered unit array/u);
      assert.match(prompt, /smallest proposed change/u);
      assert.doesNotMatch(
        prompt,
        /enumerate all units in `00 Module Admin\/40 Source Map.yaml`/u,
      );
      assert.doesNotMatch(prompt, /stale: retained YAML/u);
      const resultPath = argv[argv.indexOf("--output-last-message") + 1];
      assert.ok(resultPath);
      const order = JSON.parse(
        await readFile(join(dirname(resultPath), "work-order.json"), "utf8"),
      );
      assert.equal(order.learningSources.units.length, 50);
      assert.equal(order.learningSources.omittedUnits, 1);
      const fullMap = JSON.parse(
        await readFile(join(fixture.moduleRoot, fixture.map.path), "utf8"),
      );
      assert.equal(fullMap.record.units[50].unit, "Selected 50");
      await writeSuccessfulJournal(
        order.writeJournalPath,
        "RESOURCES.md",
        "create-file",
      );
      await writeFile(
        join(fixture.moduleRoot, "RESOURCES.md"),
        "Synthetic current source link\n",
      );
      await writeFile(
        resultPath,
        JSON.stringify(
          passOutcome({
            docWrites: [
              {
                file: "RESOURCES.md",
                summary: "Current synthetic source link",
              },
            ],
            parked: [
              {
                item: fixture.map.path,
                reason:
                  "Proposed source-map amendment requires attended publication",
                evidence: `Current digest ${fixture.map.digest}; add named reference after attended revalidation.`,
              },
            ],
          }),
        ),
      );
      return 0;
    },
  });
  const result = await session.run({ module: "MH2100", semester: "Y2S1" });
  assert.equal(launches, 1);
  assert.deepEqual(
    await readFile(join(fixture.moduleRoot, fixture.selectorPath)),
    fixture.selector,
  );
  const validated = JSON.parse(
    await readFile(join(result.artifacts, "validated-outcome.json"), "utf8"),
  );
  assert.equal(validated.journal.valid, true);
  assert.ok(result.docWrites.some(({ file }) => file === "RESOURCES.md"));
  const after = JSON.parse(
    await readFile(join(result.artifacts, "audit-after.json"), "utf8"),
  );
  assert.equal(after.selectedControls.selectorSha256, sha256(fixture.selector));
  assert.ok(
    !result.failures.some(({ code }) => code === "post-audit-unreadable"),
  );
});

for (const defect of [
  "damaged-record",
  "selector-removed",
  "selector-reselected",
  "unpublished-record",
  "invalid-result",
  "nonzero-exit",
] as const) {
  it(`retains selected ${defect} failure and suppresses correction`, async () => {
    const fixture = await selectedMaintenanceFixture();
    let launches = 0;
    const session = createCodexModuleSession({
      config: fixture.config,
      codexPath: "/synthetic/codex",
      date: "2026-08-23",
      runner: async ({ arguments: argv }) => {
        launches += 1;
        if (defect === "damaged-record")
          await writeFile(
            join(fixture.moduleRoot, fixture.map.path),
            "damaged\n",
          );
        if (defect === "selector-removed")
          await rm(join(fixture.moduleRoot, fixture.selectorPath));
        if (defect === "selector-reselected") {
          const map = JSON.parse(fixture.map.bytes.toString());
          map.record.units[0].source.topics = ["Concurrent observed amendment"];
          const bytes = Buffer.concat([
            encodeCanonicalJson(map),
            Buffer.from("\n"),
          ]);
          const digest = sha256(bytes);
          await writeFile(
            join(
              fixture.moduleRoot,
              dirname(fixture.map.path),
              `${digest}.json`,
            ),
            bytes,
          );
          const selector = JSON.parse(fixture.selector.toString());
          selector.records["source-map"] = digest;
          await writeFile(
            join(fixture.moduleRoot, fixture.selectorPath),
            Buffer.concat([encodeCanonicalJson(selector), Buffer.from("\n")]),
          );
        }
        if (defect === "unpublished-record")
          await writeFile(
            join(
              fixture.moduleRoot,
              dirname(fixture.map.path),
              "unauthorized.json",
            ),
            "{}\n",
          );
        const resultPath = argv[argv.indexOf("--output-last-message") + 1];
        assert.ok(resultPath);
        await writeFile(
          resultPath,
          defect === "invalid-result"
            ? "invalid"
            : JSON.stringify(passOutcome()),
        );
        return defect === "nonzero-exit" ? 3 : 0;
      },
    });
    const result = await session.run({ module: "MH2100", semester: "Y2S1" });
    assert.equal(launches, 1);
    assert.ok(result.failures.length > 0);
    if (
      ["damaged-record", "selector-removed", "selector-reselected"].some(
        (item) => item === defect,
      )
    )
      assert.ok(
        result.parked.some(({ item }) => item === "Module control authority"),
      );
    if (defect === "unpublished-record")
      assert.ok(
        result.failures.some(
          ({ code }) => code === "maintenance-control-write-prohibited",
        ),
      );
    if (
      [
        "damaged-record",
        "selector-removed",
        "selector-reselected",
        "unpublished-record",
      ].some((item) => item === defect)
    )
      assert.ok(result.maintenance.every(({ status }) => status === "failed"));
    await readFile(join(result.artifacts, "validated-outcome.json"));
  });
}

it("refuses a first selector appearing after legacy preflight", async () => {
  const fixture = await selectedMaintenanceFixture();
  await assert.rejects(
    verifyMaintenanceControlAuthority({
      moduleRoot: fixture.moduleRoot,
      module: "MH2100",
      semester: "Y2S1",
      selected: undefined,
    }),
    /authority changed/u,
  );
});

it("delivers selected authority through actual fake-child argv and validates its result", async () => {
  const fixture = await selectedMaintenanceFixture();
  const codexPath = join(fixture.stateRoot, "fake-codex.mjs");
  await writeFile(
    codexPath,
    `#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
const argv = process.argv.slice(2);
const resultPath = argv[argv.indexOf("--output-last-message") + 1];
const assignment = JSON.parse(argv.find(value => value.startsWith("developer_instructions=")).slice("developer_instructions=".length));
if (!assignment.includes(${JSON.stringify(fixture.map.digest)}) || !assignment.includes("record.units") || !assignment.includes("smallest proposed change")) process.exit(7);
await writeFile(join(dirname(resultPath), "actual-argv.json"), JSON.stringify(argv));
await writeFile(resultPath, ${JSON.stringify(JSON.stringify(passOutcome({ parked: [{ item: "synthetic", reason: "Attended amendment", evidence: "Synthetic selected path and digest" }] })))});
`,
  );
  await chmod(codexPath, 0o700);
  const result = await createCodexModuleSession({
    config: fixture.config,
    codexPath,
    date: "2026-08-23",
  }).run({ module: "MH2100", semester: "Y2S1" });
  const argv = JSON.parse(
    await readFile(join(result.artifacts, "actual-argv.json"), "utf8"),
  );
  assert.equal(argv[0], "exec");
  assert.equal(
    argv.at(-1),
    "Run the assigned Module Maintenance pass and return its structured report.",
  );
  const validated = JSON.parse(
    await readFile(join(result.artifacts, "validated-outcome.json"), "utf8"),
  );
  assert.equal(validated.journal.valid, true);
  assert.ok(
    !result.failures.some(({ code }) =>
      ["session-exit", "session-result-unreadable"].includes(code),
    ),
  );
  const evidenceRoot = process.env.AOS_SELECTED_MAINTENANCE_EVIDENCE;
  if (evidenceRoot !== undefined)
    for (const name of [
      "actual-argv.json",
      "work-order.json",
      "validated-outcome.json",
      "audit-after.json",
    ])
      await writeFile(
        join(evidenceRoot, name),
        await readFile(join(result.artifacts, name)),
      );
});

async function writeSuccessfulJournal(
  path: string,
  target: string,
  operation: "create-directory" | "create-file" | "replace-file",
): Promise<void> {
  await writeFile(
    path,
    `${JSON.stringify({
      schemaVersion: 1,
      type: "intent",
      id: "fixture-operation",
      path: target,
      operation,
      plannedResult: "fixture change",
      proofs: {
        containment: "fixture realpath containment",
        deliberateTarget: "fixture exclusive target",
        materialization: "fixture materialized bytes",
        freshReading: "fixture fresh listing",
      },
    })}\n${JSON.stringify({
      schemaVersion: 1,
      type: "result",
      id: "fixture-operation",
      path: target,
      operation,
      outcome: "completed",
      actual: "fixture fresh target state",
    })}\n`,
  );
}

async function maintenanceFixture(): Promise<{
  config: {
    driveMount: string;
    stateRoot: string;
    activeSemester: string;
    semesters: {
      Y2S1: { root: string; status: "active"; modules: string[] };
    };
  };
  moduleRoot: string;
  stateRoot: string;
}> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-routine-session-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const moduleRoot = join(driveMount, "Modules", "Y2S1", "MH2100");
  const controls = moduleControlContents(validModuleControls());
  await mkdir(stateRoot, { recursive: true });
  for (const [relativePath, kind] of [
    ...universalPaths,
    ...learningWorkspacePaths,
  ]) {
    const path = join(moduleRoot, relativePath);
    if (kind === "directory") {
      await mkdir(path, { recursive: true });
    } else {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, controls.get(relativePath) ?? "fixture\n");
    }
  }
  await writeFile(
    join(moduleRoot, "NTULearn", "Sync status.json"),
    `${JSON.stringify({
      schemaVersion: 1,
      producer: "ntulearn",
      status: "complete",
      startedAt: "2026-08-22T21:00:00.000Z",
      finishedAt: "2026-08-22T21:05:00.000Z",
      lastSuccessfulAt: "2026-08-22T21:05:00.000Z",
      counts: {
        downloaded: 0,
        skipped: 0,
        markdown: 0,
        uncopied: 0,
        failures: 0,
      },
      unread: [],
    })}\n`,
  );
  return {
    moduleRoot,
    stateRoot,
    config: {
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: {
          root: "Modules/Y2S1",
          status: "active",
          modules: ["MH2100"],
        },
      },
    },
  };
}

it("uses explicit Sol settings while preserving the sandbox and global/default settings", () => {
  const base = {
    prompt: "synthetic",
    schemaPath: "/private/schema",
    resultPath: "/private/result",
    writeJournalDirectory: "/private/journal",
  };
  const overridden = codexSessionArguments({
    ...base,
    sessionSettings: { model: "gpt-6.1-sol", reasoningEffort: "medium" },
  });
  assert.equal(overridden[overridden.indexOf("--model") + 1], "gpt-6.1-sol");
  assert.ok(overridden.includes('model_reasoning_effort="medium"'));
  assert.equal(
    overridden[overridden.indexOf("--sandbox") + 1],
    "workspace-write",
  );
  assert.equal(
    overridden[overridden.indexOf("--add-dir") + 1],
    base.writeJournalDirectory,
  );
  assert.ok(
    !overridden.some(
      (argument) =>
        argument.includes("bypass") || argument.includes("ignore-rules"),
    ),
  );
  const defaults = codexSessionArguments(base);
  assert.equal(defaults[defaults.indexOf("--model") + 1], "gpt-6-luna");
  assert.ok(defaults.includes('model_reasoning_effort="max"'));
  assert.throws(
    () =>
      codexSessionArguments({
        ...base,
        sessionSettings: { model: "unapproved", reasoningEffort: "medium" },
      }),
    /Morning session overrides/u,
  );
});

it("runs the Module's Sol session inside an isolated retained evidence root", async () => {
  const { createRetainedRoutineRoot } = await import(
    "../../src/routine/index.js"
  );
  const fixture = await maintenanceFixture();
  const artifactStateRoot = await createRetainedRoutineRoot(fixture.stateRoot);
  let invoked = false;
  const session = createCodexModuleSession({
    config: fixture.config,
    codexPath: "/private/synthetic-codex",
    date: "2026-08-23",
    artifactStateRoot,
    sessionSettings: { model: "gpt-6.1-sol", reasoningEffort: "medium" },
    runner: async (input) => {
      invoked = true;
      assert.equal(flagFrom(input.arguments, "--model"), "gpt-6.1-sol");
      assert.equal(flagFrom(input.arguments, "--sandbox"), "workspace-write");
      assert.ok(input.arguments.includes('model_reasoning_effort="medium"'));
      assert.ok(input.logPath.startsWith(artifactStateRoot));
      assert.equal(input.moduleRoot, fixture.moduleRoot);
      await writeFile(
        flagFrom(input.arguments, "--output-last-message"),
        JSON.stringify(passOutcome()),
      );
      return 0;
    },
  });
  const result = await session.run({ semester: "Y2S1", module: "MH2100" });
  assert.equal(invoked, true);
  assert.ok(result.artifacts.startsWith(artifactStateRoot));
  await readFile(
    join(result.artifacts, MORNING_SESSION_VALIDATED_OUTCOME_FILENAME),
    "utf8",
  );
});

it("supplies the canonical safety procedure read-only from the production Module session", async () => {
  const fixture = await maintenanceFixture();
  const canonical = await readFile(
    new URL("../../../docs/agents/safe-drive-testing.md", import.meta.url),
  );
  const session = createCodexModuleSession({
    config: fixture.config,
    codexPath: "/private/synthetic-codex",
    date: "2026-08-23",
    runner: async (input) => {
      const resultPath = flagFrom(input.arguments, "--output-last-message");
      const artifacts = dirname(resultPath);
      const workOrder = JSON.parse(
        await readFile(
          join(artifacts, MORNING_SESSION_WORK_ORDER_FILENAME),
          "utf8",
        ),
      );
      const evidence = workOrder.safetyProcedure;
      assert.equal(evidence.source, "docs/agents/safe-drive-testing.md");
      assert.equal(evidence.sha256, sha256Bytes(canonical));
      assert.ok(canonical.equals(await readFile(evidence.snapshotPath)));
      assert.equal((await stat(evidence.snapshotPath)).mode & 0o777, 0o400);
      assert.equal(flagFrom(input.arguments, "--sandbox"), "workspace-write");
      assert.equal(
        flagFrom(input.arguments, "--add-dir"),
        join(artifacts, MORNING_SESSION_WRITE_JOURNAL_DIRECTORY),
      );
      assert.equal(
        input.arguments.filter((argument) => argument === "--add-dir").length,
        1,
      );
      const prompt = developerAssignment(input.arguments);
      assert.ok(prompt.includes(evidence.snapshotPath));
      assert.ok(prompt.includes(evidence.sha256));
      assert.ok(!prompt.includes("No verified safety procedure was supplied"));
      const read = spawnSync(
        process.execPath,
        [
          "-e",
          "process.stdout.write(require('fs').readFileSync(process.argv[1]))",
          evidence.snapshotPath,
        ],
        { cwd: input.moduleRoot },
      );
      assert.equal(read.status, 0);
      assert.ok(read.stdout.equals(canonical));
      await writeFile(resultPath, JSON.stringify(passOutcome()));
      return 0;
    },
  });
  const result = await session.run({ semester: "Y2S1", module: "MH2100" });
  assert.ok(
    !result.failures.some(({ code }) => code === "session-runner-failed"),
  );
});

for (const arrivals of [1, 101])
  it(`retains ${arrivals} arrivals after a successful session that places nothing`, async () => {
    const fixture = await maintenanceFixture();
    const historicalEvents = Array.from({ length: 150 }, (_, index) =>
      JSON.stringify({
        schema_version: 1,
        source_id: `Historical ${index}.pdf`,
        integration: "ntulearn",
        role: "primary",
        source_path: `Historical ${index}.pdf`,
        decision: "source-only",
        evidence: "Synthetic historical path",
        timestamp: "2026-08-22T00:00:00Z",
      }),
    );
    for (let index = 0; index < arrivals; index++) {
      await writeFile(
        join(fixture.moduleRoot, "NTULearn", `arrival-${index}.pdf`),
        "synthetic source",
      );
    }
    await writeFile(
      join(fixture.moduleRoot, "00 Module Admin/20 Curation Register.jsonl"),
      `${historicalEvents.join("\n")}\n`,
    );
    let prompt = "";
    const session = createCodexModuleSession({
      config: fixture.config,
      codexPath: "/private/synthetic-codex",
      date: "2026-08-23",
      clock: () => new Date("2026-08-22T22:00:00Z"),
      runner: async (input) => {
        prompt =
          input.arguments.find((argument) =>
            argument.startsWith("developer_instructions="),
          ) ?? "";
        await writeFile(
          flagFrom(input.arguments, "--output-last-message"),
          JSON.stringify(passOutcome()),
        );
        return 0;
      },
    });
    const result = await session.run({ semester: "Y2S1", module: "MH2100" });
    const order = JSON.parse(
      await readFile(
        join(result.artifacts, MORNING_SESSION_WORK_ORDER_FILENAME),
        "utf8",
      ),
    );
    assert.equal(order.curation.counts.unrecorded, arrivals);
    assert.equal(order.curation.bulkHistoricalSourcePaths, 150);
    assert.equal(order.curation.omittedItems, Math.max(0, arrivals - 100));
    assert.equal(order.curation.worklist.length, Math.min(arrivals, 100));
    assert.ok(
      order.curation.worklist.every(
        ({ kind }: { kind: string }) => kind === "unrecorded",
      ),
    );
    assert.match(prompt, /bulkHistoricalSourcePaths/u);
    assert.doesNotMatch(prompt, /Historical \d+\.pdf/u);
    const before = JSON.parse(
      await readFile(join(result.artifacts, "curation-before.json"), "utf8"),
    );
    const after = JSON.parse(
      await readFile(join(result.artifacts, "curation-after.json"), "utf8"),
    );
    assert.deepEqual(after, before);
    assert.equal(after.counts.unrecorded, arrivals);
    assert.equal(after.counts["missing-recorded-source"], 150);
    assert.equal(after.omittedItems, arrivals + 50);
    const publicReport = renderPublicMorningReport({
      date: "2026-08-23",
      prelude: [],
      modules: [result],
    });
    assert.match(publicReport, /curation-pending/u);
    assert.doesNotMatch(publicReport, /arrival-0.pdf|NTULearn\//u);
    assert.ok(
      result.failures.some(
        ({ code, message }) =>
          code === "curation-pending" &&
          message.includes(`retains ${arrivals} path`),
      ),
    );
    assert.ok(
      result.noted.some(
        ({ item, note }) =>
          item === "historical-source-path-observations" &&
          note.includes("150"),
      ),
    );
    assert.ok(
      !result.failures.some(
        ({ code }) =>
          code === "session-runner-failed" || code === "session-exit",
      ),
    );
    assert.equal(
      await readFile(
        join(fixture.moduleRoot, "NTULearn", "arrival-0.pdf"),
        "utf8",
      ),
      "synthetic source",
    );
  });

for (const rederived of [false, true])
  it(`independently distinguishes ${rederived ? "missing derived outputs" : "historical missing paths"} after model success`, async () => {
    const fixture = await maintenanceFixture();
    const event = {
      schema_version: rederived ? 2 : 1,
      source_id: "combined.pdf",
      integration: "ntulearn",
      role: "primary",
      source_path: "combined.pdf",
      decision: rederived ? "rederived" : "source-only",
      ...(rederived
        ? {
            derived: [
              "10 Lectures/01 Chapter.pdf",
              "10 Lectures/02 Chapter.pdf",
            ],
          }
        : {}),
      evidence: "Synthetic existing decision",
      timestamp: "2026-08-22T00:00:00Z",
    };
    await writeFile(
      join(fixture.moduleRoot, "00 Module Admin/20 Curation Register.jsonl"),
      `${JSON.stringify(event)}\n`,
    );
    if (rederived) {
      await mkdir(join(fixture.moduleRoot, "10 Lectures"), { recursive: true });
      await writeFile(
        join(fixture.moduleRoot, "NTULearn/combined.pdf"),
        "synthetic source",
      );
      await writeFile(
        join(fixture.moduleRoot, "10 Lectures/01 Chapter.pdf"),
        "synthetic derived chapter",
      );
    }
    const session = createCodexModuleSession({
      config: fixture.config,
      codexPath: "/private/synthetic-codex",
      date: "2026-08-23",
      clock: () => new Date("2026-08-22T22:00:00Z"),
      runner: async (input) => {
        await writeFile(
          flagFrom(input.arguments, "--output-last-message"),
          JSON.stringify(passOutcome()),
        );
        return 0;
      },
    });
    const result = await session.run({ semester: "Y2S1", module: "MH2100" });
    const order = JSON.parse(
      await readFile(
        join(result.artifacts, MORNING_SESSION_WORK_ORDER_FILENAME),
        "utf8",
      ),
    );
    assert.equal(order.curation.bulkHistoricalSourcePaths, 0);
    assert.ok(
      order.curation.worklist.some(
        ({ kind }: { kind: string }) =>
          kind ===
          (rederived ? "missing-derived-output" : "missing-recorded-source"),
      ),
    );
    const after = JSON.parse(
      await readFile(join(result.artifacts, "curation-after.json"), "utf8"),
    );
    assert.equal(
      after.counts[
        rederived ? "missing-derived-output" : "missing-recorded-source"
      ],
      1,
    );
    assert.equal(
      result.failures.some(({ code }) => code === "curation-pending"),
      rederived,
    );
    assert.equal(
      result.noted.some(
        ({ item }) => item === "historical-source-path-observations",
      ),
      !rederived,
    );
    assert.equal(after.counts.settled, 0);
  });
