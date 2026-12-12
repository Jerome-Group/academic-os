import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { parse } from "yaml";
import {
  loadLocalConfig,
  resolveConfiguredResearchProject,
} from "../../src/config/index.js";
import {
  researchProjectControlPaths,
  researchProjectJsonControlPaths,
} from "../../src/conformance/research-project-control-paths.js";
import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";
import { readResearchProjectAuthority } from "../../src/mounted/research-project-authority.js";
import { seedMountedResearchProject } from "../../src/mounted/seed-mounted-research-project.js";
import { createResearchProjectSeedPlan } from "../../src/seed/create-research-project-seed-plan.js";
import type { ResearchProjectInitialFile } from "../../src/seed/index.js";
import {
  initialMeetingNote,
  initialMeetingNotePath,
  initialSchedulePath,
  researchMeetingInitialFiles,
} from "../support/research-meeting-intake.js";
import { runCli } from "../support/run-cli.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("academic-os research-project CLI", () => {
  for (const profile of ["ureca", "generic"] as const) {
    for (const home of ["30 Deliverables", "90 Resources"]) {
      it(`refuses an undeclared ${home} category for ${profile} [RP-ROOT-002]`, async () => {
        const fixture = await seededFixture(profile);
        const path = `${home}/99 Undeclared`;
        await mkdir(join(fixture.projectRoot, path));
        const payload = join(fixture.projectRoot, path, "source.txt");
        await writeFile(payload, "Retained synthetic content\n");
        const audit = await runCli(
          "audit",
          "--config",
          fixture.configPath,
          "--research-project",
          "example-project",
          "--json",
        );
        assert.equal(audit.exitCode, 1, audit.stdout + audit.stderr);
        const report = JSON.parse(audit.stdout);
        assert.equal(report.outcome, "deviation");
        assert.ok(
          report.findings.some(
            (finding: { ruleId: string; path: string; status: string }) =>
              finding.ruleId === "RP-ROOT-002" &&
              finding.path === path &&
              finding.status === "fail",
          ),
        );
        assert.equal(
          await readFile(payload, "utf8"),
          "Retained synthetic content\n",
        );
      });
    }
    it(`retains ${profile} permitted interiors and direct category-root files [RP-ROOT-002]`, async () => {
      const fixture = await seededFixture(profile);
      const nested = [
        "90 Resources/00 Unclassified/nested/deeper",
        ...(profile === "ureca"
          ? [
              "30 Deliverables/10 Abstract/nested/deeper",
              "90 Resources/20 Research Aids/nested",
            ]
          : []),
      ];
      for (const path of nested)
        await mkdir(join(fixture.projectRoot, path), { recursive: true });
      for (const home of ["30 Deliverables", "90 Resources"])
        await writeFile(
          join(fixture.projectRoot, home, "source.txt"),
          "Synthetic source\n",
        );
      const audit = await runCli(
        "audit",
        "--config",
        fixture.configPath,
        "--research-project",
        "example-project",
        "--json",
      );
      assert.equal(audit.exitCode, 0, audit.stdout + audit.stderr);
      assert.equal(JSON.parse(audit.stdout).outcome, "conformant");
    });
  }

  it("previews, applies, and audits one configured project [RP-SEED-002] [RP-AUDIT-002]", async () => {
    const fixture = await setupFixture();
    const target = [
      "seed",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--profile",
      fixture.profilePath,
      "--definition",
      fixture.definitionPath,
    ];

    const preview = await runCli(...target, "--json");
    assert.equal(preview.exitCode, 0, preview.stderr);
    assert.equal(JSON.parse(preview.stdout).outcome, "preview");
    assert.deepEqual(await readdir(fixture.projectRoot), ["Icon\r"]);
    const repeatedPreview = await runCli(...target, "--json");
    assert.equal(repeatedPreview.exitCode, 0, repeatedPreview.stderr);
    assert.deepEqual(
      JSON.parse(repeatedPreview.stdout),
      JSON.parse(preview.stdout),
    );

    const applied = await runCli(...target, "--apply", "--json");
    assert.equal(applied.exitCode, 0, applied.stderr);
    assert.deepEqual(JSON.parse(applied.stdout).project, {
      key: "example-project",
      folder: "Example Project",
    });
    assert.equal(JSON.parse(applied.stdout).outcome, "completed");
    assert.equal(
      await readFile(join(fixture.projectRoot, "Icon\r"), "utf8"),
      "",
    );
    const expectedControls = new Map([
      [
        "10 Project Definition.yaml",
        await readFile(fixture.definitionPath, "utf8"),
      ],
      ["20 Source Register.yaml", "sources: []\n"],
      ["30 Task Register.yaml", "tasks: []\n"],
      ["40 Research Map.yaml", "threads: []\n"],
      ["50 Deliverable Register.yaml", "deliverables: []\n"],
    ]);
    const replay = await runCli(...target, "--apply", "--resume", "--json");
    assert.equal(replay.exitCode, 0, replay.stdout + replay.stderr);
    assert.deepEqual(JSON.parse(replay.stdout).operations, []);
    for (const [name, expected] of expectedControls) {
      assert.equal(
        await readFile(
          join(fixture.projectRoot, "00 Project Admin", name),
          "utf8",
        ),
        expected,
        name,
      );
    }
    await assertSavedPolicyBinding(fixture, target, "add-v2");

    const audit = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--json",
    );
    assert.equal(audit.exitCode, 0, audit.stderr);
    const report = JSON.parse(audit.stdout);
    assert.equal(report.mode, "research-project");
    assert.equal(report.outcome, "conformant");
    assert.equal(report.contractVersion, 3);
    assert.equal(report.inventoryProvenance.source, "mounted");
    assert.equal(report.proposedOperations.length, 0);
    assert.equal(report.observation.schemaVersion, 1);
    assert.equal(report.observation.ruleSetVersion, 2);
    assert.match(
      report.observation.path,
      /\/observations\/research-projects\/[a-f0-9]{64}\//u,
    );
    assert.equal(report.comparison.basis, "no-prior-observation");
    assert.deepEqual(
      report.historyDiagnostics.map(({ kind }: { kind: string }) => kind),
      ["missing-history"],
    );

    const repeated = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--json",
    );
    const repeatedReport = JSON.parse(repeated.stdout);
    assert.equal(repeatedReport.comparison.basis, "compatible-observation");
    assert.deepEqual(repeatedReport.comparison.new, []);
    assert.deepEqual(repeatedReport.comparison.resolved, []);
    await writeFile(
      join(dirname(repeatedReport.observation.path), "corrupt-for-human.json"),
      "{not json",
    );

    const human = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
    );
    assert.match(human.stdout, /Observation: .*research-projects/u);
    assert.match(human.stdout, /Comparison: compatible-observation/u);
    assert.match(human.stdout, /History \[corrupt-history\]/u);
  });

  it("rejects mixed module and research targets and requires an explicit Drive folder ID", async () => {
    const fixture = await setupFixture();
    const mixed = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--semester",
      "Y2S1",
      "--module",
      "MH2100",
      "--research-project",
      "example-project",
      "--json",
    );
    assert.equal(mixed.exitCode, 2);
    assert.equal(JSON.parse(mixed.stdout).error.code, "invalid-arguments");

    const drive = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--inventory",
      "drive-api",
      "--json",
    );
    assert.equal(drive.exitCode, 2);
    assert.match(
      JSON.parse(drive.stdout).error.message,
      /researchProjectFolderIds\.example-project/u,
    );
  });

  it("loads an approved initial manifest only for an explicit research project", async () => {
    const fixture = await setupFixture();
    const bytes = Buffer.from([0, 255, 10, 128, 65]);
    const sourcePath = join(fixture.root, "source.pdf");
    await writeFile(sourcePath, bytes);
    const manifestPath = join(fixture.root, "initial-files.json");
    await writeFile(
      manifestPath,
      JSON.stringify({
        schemaVersion: 1,
        files: [
          {
            destination: "10 Source Materials/20 Core Sources/source.pdf",
            source: "source.pdf",
            sha256: createHash("sha256").update(bytes).digest("hex"),
            encoding: "binary",
          },
        ],
      }),
    );
    const target = [
      "seed",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--profile",
      fixture.profilePath,
      "--definition",
      fixture.definitionPath,
      "--initial-files-manifest",
      manifestPath,
    ];

    const preview = await runCli(...target, "--json");
    assert.equal(preview.exitCode, 0, preview.stderr);
    const report = JSON.parse(preview.stdout);
    assert.deepEqual(
      report.operations.find(({ path }: { path: string }) =>
        path.endsWith("source.pdf"),
      ),
      {
        kind: "file",
        path: "10 Source Materials/20 Core Sources/source.pdf",
      },
    );
    assert.doesNotMatch(preview.stdout, /AP8KgEE=/u);

    const applied = await runCli(...target, "--apply", "--json");
    assert.equal(applied.exitCode, 0, applied.stderr);
    assert.deepEqual(
      await readFile(
        join(
          fixture.projectRoot,
          "10 Source Materials",
          "20 Core Sources",
          "source.pdf",
        ),
      ),
      bytes,
    );

    const moduleOnly = await runCli(
      "seed",
      "--config",
      fixture.configPath,
      "--profile",
      fixture.profilePath,
      "--definition",
      fixture.definitionPath,
      "--initial-files-manifest",
      manifestPath,
      "--json",
    );
    assert.equal(moduleOnly.exitCode, 2);
    assert.equal(JSON.parse(moduleOnly.stdout).error.code, "invalid-arguments");
  });

  it("previews, publishes, replays and audits a complete policy v2 Meeting with exact bytes", async () => {
    const fixture = await setupFixture({ existing: false, generic: true });
    const files = researchMeetingInitialFiles();
    const manifestPath = await writeIntakeManifest(fixture.root, files);
    const target = meetingSeedArguments(fixture, manifestPath);

    const preview = await runCli(...target, "--json");
    assert.equal(preview.exitCode, 0, preview.stdout);
    assert.equal(JSON.parse(preview.stdout).outcome, "preview");
    assert.deepEqual(await readdir(fixture.researchRoot), []);
    assert.deepEqual(await readdir(fixture.stateRoot), []);
    assert.doesNotMatch(preview.stdout, /Exact approved prose|AP8KgEE=/u);

    const applied = await runCli(...target, "--apply", "--json");
    assert.equal(applied.exitCode, 0, applied.stdout);
    assert.equal(JSON.parse(applied.stdout).outcome, "completed");
    await assertIntakeBytes(fixture.projectRoot, files);
    const journal = await onlyJournal(fixture.stateRoot);
    assert.equal(
      JSON.parse(journal.bytes.toString("utf8").split("\n")[0] ?? "").plan
        .intakePolicyVersion,
      2,
    );
    const paths = await readdir(fixture.projectRoot, { recursive: true });

    const replay = await runCli(...target, "--apply", "--resume", "--json");
    assert.equal(replay.exitCode, 0, replay.stdout);
    assert.equal(JSON.parse(replay.stdout).outcome, "completed");
    assert.deepEqual(JSON.parse(replay.stdout).operations, []);
    assert.deepEqual(
      await readdir(fixture.projectRoot, { recursive: true }),
      paths,
    );
    await assertIntakeBytes(fixture.projectRoot, files);
    assert.deepEqual(
      (await onlyJournal(fixture.stateRoot)).bytes,
      journal.bytes,
    );

    const audit = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--json",
    );
    assert.equal(audit.exitCode, 0, audit.stdout);
    const report = JSON.parse(audit.stdout);
    assert.equal(report.outcome, "conformant");
    assert.equal(report.contractVersion, 3);
    assert.equal(
      report.findings.find(
        ({ ruleId }: { ruleId: string }) => ruleId === "RP-MEETINGS-001",
      ).status,
      "pass",
    );

    const changedPolicy = JSON.parse(await readFile(manifestPath, "utf8"));
    changedPolicy.schemaVersion = 3;
    await writeFile(manifestPath, JSON.stringify(changedPolicy));
    const unsupported = await runCli(
      ...target,
      "--apply",
      "--resume",
      "--json",
    );
    assert.equal(unsupported.exitCode, 2, unsupported.stdout);
    assert.match(
      JSON.parse(unsupported.stdout).error.message,
      /closed schema v1 or v2/u,
    );
    assert.deepEqual(
      (await onlyJournal(fixture.stateRoot)).bytes,
      journal.bytes,
    );
    await assertIntakeBytes(fixture.projectRoot, files);

    changedPolicy.schemaVersion = 2;
    await writeFile(manifestPath, JSON.stringify(changedPolicy));
    for (const savedPolicy of [
      { version: 3, extraIdentity: {} },
      { version: 3, extraIdentity: { module: "AA9999", semester: "Y2S1" } },
      { version: 2, extraIdentity: { module: "AA9999", semester: "Y2S1" } },
    ]) {
      for (const recomputeDigest of [false, true]) {
        const events = journal.bytes
          .toString("utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line));
        Object.assign(events[0].plan, savedPolicy.extraIdentity, {
          intakePolicyVersion: savedPolicy.version,
        });
        if (recomputeDigest)
          events[0].planDigest = createHash("sha256")
            .update(JSON.stringify(events[0].plan))
            .digest("hex");
        const unsupportedJournal = `${events.map((event) => JSON.stringify(event)).join("\n")}\n`;
        await writeFile(journal.path, unsupportedJournal);
        const refusedReplay = await runCli(
          ...target,
          "--apply",
          "--resume",
          "--json",
        );
        assert.equal(refusedReplay.exitCode, 1, refusedReplay.stdout);
        assert.match(
          JSON.parse(refusedReplay.stdout).evidence.join(" "),
          /ambiguous journal entry/u,
        );
        assert.equal(await readFile(journal.path, "utf8"), unsupportedJournal);
        await assertIntakeBytes(fixture.projectRoot, files);
      }
    }
    await writeFile(journal.path, journal.bytes);
    await assertSavedPolicyBinding(fixture, target, "remove-v2");
  });

  it("refuses duplicate and escaped conflicting manifest versions before publication", async () => {
    for (const keys of [
      '"schemaVersion":1,"schemaVersion":2',
      '"schemaVersion":2,"schemaVersion":1',
      String.raw`"schemaVersion":1,"\u0073chemaVersion":2`,
      String.raw`"schemaVersion":2,"\u0073chemaVersion":1`,
    ]) {
      const fixture = await setupFixture({ existing: false, generic: true });
      const files = researchMeetingInitialFiles();
      const manifestPath = await writeIntakeManifest(fixture.root, files);
      const canonical = JSON.parse(await readFile(manifestPath, "utf8"));
      const payloads = await Promise.all(
        files.map((_, index) =>
          readFile(join(fixture.root, `intake-${index}.payload`)),
        ),
      );
      await writeFile(
        manifestPath,
        `{${keys},"files":${JSON.stringify(canonical.files)}}`,
      );
      const result = await runCli(
        ...meetingSeedArguments(fixture, manifestPath),
        "--apply",
        "--json",
      );
      assert.equal(result.exitCode, 2, result.stdout);
      assert.equal(JSON.parse(result.stdout).error.code, "invalid-config");
      assert.match(JSON.parse(result.stdout).error.message, /unique keys/u);
      assert.deepEqual(await readdir(fixture.researchRoot), []);
      assert.deepEqual(await readdir(fixture.stateRoot), []);
      for (const [index, bytes] of payloads.entries())
        assert.deepEqual(
          await readFile(join(fixture.root, `intake-${index}.payload`)),
          bytes,
        );
    }
  });

  it("previews, publishes, replays and audits a CRLF Meeting without changing its bytes", async () => {
    const fixture = await setupFixture({ existing: false, generic: true });
    const files = researchMeetingInitialFiles().map((file) =>
      file.destination === initialMeetingNotePath && file.encoding === "utf8"
        ? { ...file, contents: file.contents.replaceAll("\n", "\r\n") }
        : file,
    );
    const manifest = await writeIntakeManifest(fixture.root, files);
    const target = meetingSeedArguments(fixture, manifest);

    const preview = await runCli(...target, "--json");
    assert.equal(preview.exitCode, 0, preview.stdout);
    assert.equal(JSON.parse(preview.stdout).outcome, "preview");
    assert.deepEqual(await readdir(fixture.researchRoot), []);
    assert.deepEqual(await readdir(fixture.stateRoot), []);

    const applied = await runCli(...target, "--apply", "--json");
    assert.equal(applied.exitCode, 0, applied.stdout);
    assert.equal(JSON.parse(applied.stdout).outcome, "completed");
    await assertIntakeBytes(fixture.projectRoot, files);
    const journal = await onlyJournal(fixture.stateRoot);

    const replay = await runCli(...target, "--apply", "--resume", "--json");
    assert.equal(replay.exitCode, 0, replay.stdout);
    assert.equal(JSON.parse(replay.stdout).outcome, "completed");
    assert.deepEqual(JSON.parse(replay.stdout).operations, []);
    assert.deepEqual(
      (await onlyJournal(fixture.stateRoot)).bytes,
      journal.bytes,
    );
    await assertIntakeBytes(fixture.projectRoot, files);

    const audit = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--json",
    );
    assert.equal(audit.exitCode, 0, audit.stdout);
    const report = JSON.parse(audit.stdout);
    assert.equal(report.outcome, "conformant");
    assert.equal(report.contractVersion, 3);
    assert.equal(
      report.findings.find(
        ({ ruleId }: { ruleId: string }) => ruleId === "RP-MEETINGS-001",
      ).status,
      "pass",
    );
    await assertIntakeBytes(fixture.projectRoot, files);
  });

  it("refuses invalid Meeting intake before publication", async () => {
    const cases: Array<{
      name: string;
      files: ResearchProjectInitialFile[];
      message: RegExp;
      policyVersion?: number;
    }> = [
      {
        name: "missing note",
        files: researchMeetingInitialFiles().filter(
          ({ destination }) => destination !== initialMeetingNotePath,
        ),
        message: /requires file .*Meeting.md|No readable meeting note/u,
      },
      {
        name: "invalid note",
        files: researchMeetingInitialFiles().map((file) =>
          file.destination === initialMeetingNotePath
            ? {
                destination: file.destination,
                encoding: "utf8",
                contents: initialMeetingNote
                  .replace("date: 2026-11-06", "date: 2026-11-07")
                  .replaceAll("\n", "\r\n"),
              }
            : file,
        ),
        message: /date must be 2026-11-06/u,
      },
      {
        name: "incomplete CRLF front matter",
        files: researchMeetingInitialFiles().map((file) =>
          file.destination === initialMeetingNotePath &&
          file.encoding === "utf8"
            ? {
                ...file,
                contents: file.contents
                  .replace("\n---\n", "\n")
                  .replaceAll("\n", "\r\n"),
              }
            : file,
        ),
        message: /requires YAML front matter/u,
      },
      {
        name: "malformed CRLF YAML",
        files: researchMeetingInitialFiles().map((file) =>
          file.destination === initialMeetingNotePath &&
          file.encoding === "utf8"
            ? {
                ...file,
                contents: file.contents
                  .replace("participants:", "participants: [")
                  .replaceAll("\n", "\r\n"),
              }
            : file,
        ),
        message: /front matter is not valid YAML/u,
      },
      {
        name: "missing schedule",
        files: researchMeetingInitialFiles().filter(
          ({ destination }) => destination !== initialSchedulePath,
        ),
        message: /Schedule omits meeting directory/u,
      },
      {
        name: "inconsistent schedule",
        files: researchMeetingInitialFiles().map((file) =>
          file.destination === initialSchedulePath && file.encoding === "utf8"
            ? {
                ...file,
                contents: file.contents.replace("| planned |", "| confirmed |"),
              }
            : file,
        ),
        message: /must match Meeting.md status planned/u,
      },
      {
        name: "binary schedule",
        files: researchMeetingInitialFiles().map((file) =>
          file.destination === initialSchedulePath
            ? {
                destination: file.destination,
                encoding: "binary",
                contentsBase64: "AP8=",
              }
            : file,
        ),
        message: /requires utf8 encoding/u,
      },
      {
        name: "pinned replacement",
        files: [
          ...researchMeetingInitialFiles(),
          {
            destination: "AGENTS.md",
            encoding: "utf8",
            contents: "replacement\n",
          },
        ],
        message: /cannot replace pinned or fixed/u,
      },
      {
        name: "legacy schedule replacement",
        files: researchMeetingInitialFiles(),
        policyVersion: 1,
        message: /requires initial-intake policy v2/u,
      },
      {
        name: "unsupported policy",
        files: researchMeetingInitialFiles(),
        policyVersion: 3,
        message: /closed schema v1 or v2/u,
      },
    ];
    for (const testCase of cases) {
      const fixture = await setupFixture({ existing: false, generic: true });
      const manifest = await writeIntakeManifest(
        fixture.root,
        testCase.files,
        testCase.policyVersion,
      );
      const result = await runCli(
        ...meetingSeedArguments(fixture, manifest),
        "--apply",
        "--json",
      );
      assert.notEqual(result.exitCode, 0, testCase.name);
      assert.match(result.stdout, testCase.message, testCase.name);
      assert.deepEqual(await readdir(fixture.researchRoot), [], testCase.name);
      await assert.rejects(
        readdir(join(fixture.stateRoot, "journals", "seeds")),
      );
    }
  });

  it("preserves conflicting existing notes and schedules before any planned creation", async () => {
    for (const destination of [initialMeetingNotePath, initialSchedulePath]) {
      const fixture = await setupFixture({ generic: true });
      const path = join(fixture.projectRoot, destination);
      await mkdir(dirname(path), { recursive: true });
      const sentinel = Buffer.from(
        `Existing Owner content at ${destination}\n`,
      );
      await writeFile(path, sentinel);
      const paths = await readdir(fixture.projectRoot, { recursive: true });
      const manifest = await writeIntakeManifest(
        fixture.root,
        researchMeetingInitialFiles(),
      );
      const result = await runCli(
        ...meetingSeedArguments(fixture, manifest),
        "--apply",
        "--json",
      );
      assert.equal(result.exitCode, 1, result.stdout);
      assert.match(
        JSON.parse(result.stdout).evidence.join(" "),
        /conflicts with/u,
      );
      assert.deepEqual(await readFile(path), sentinel);
      assert.deepEqual(
        await readdir(fixture.projectRoot, { recursive: true }),
        paths,
      );
      await assert.rejects(
        readdir(join(fixture.stateRoot, "journals", "seeds")),
      );
    }
  });
});

describe("Research-project NTULearn binding through seed and audit", () => {
  for (const profile of ["generic", "ureca"] as const) {
    it(`seeds v4 ${profile} before its importer creates the mirror`, async () => {
      const fixture = await setupFixture({ generic: profile === "generic" });
      const source = (await readFile(fixture.definitionPath, "utf8")).replace(
        "contract_version: 3",
        "contract_version: 4",
      );
      const definition = `${JSON.stringify(parse(`${source}imports:\n  ntulearn:\n    course_id: _123_1\n`), null, 2)}\n`;
      await writeFile(fixture.definitionPath, definition);
      const seeded = await runCli(
        "seed",
        "--config",
        fixture.configPath,
        "--research-project",
        "example-project",
        "--profile",
        fixture.profilePath,
        "--definition",
        fixture.definitionPath,
        "--apply",
        "--json",
      );
      assert.equal(seeded.exitCode, 0, seeded.stdout + seeded.stderr);
      assert.equal(JSON.parse(seeded.stdout).outcome, "completed");
      const auditArgs = [
        "audit",
        "--config",
        fixture.configPath,
        "--research-project",
        "example-project",
        "--json",
      ];
      const beforeSync = await runCli(...auditArgs);
      assert.equal(
        beforeSync.exitCode,
        0,
        beforeSync.stdout + beforeSync.stderr,
      );
      assert.equal(JSON.parse(beforeSync.stdout).contractVersion, 4);
      assert.ok(!(await readdir(fixture.projectRoot)).includes("NTULearn"));
      const mirror = join(fixture.projectRoot, "NTULearn");
      await mkdir(mirror);
      const payload = Buffer.from("Synthetic official programme notice\n");
      await writeFile(join(mirror, "Programme Notice.txt"), payload);
      const afterSync = await runCli(...auditArgs);
      assert.equal(afterSync.exitCode, 0, afterSync.stdout + afterSync.stderr);
      const report = JSON.parse(afterSync.stdout);
      assert.equal(report.outcome, "conformant");
      assert.equal(
        report.findings.find(
          (finding: { ruleId: string }) => finding.ruleId === "RP-IMPORTS-001",
        )?.status,
        "pass",
      );
      assert.deepEqual(
        await readFile(join(mirror, "Programme Notice.txt")),
        payload,
      );
      assert.equal(
        await readFile(
          join(
            fixture.projectRoot,
            "00 Project Admin/10 Project Definition.json",
          ),
          "utf8",
        ),
        definition,
      );
      const replay = await runCli(
        "seed",
        "--config",
        fixture.configPath,
        "--research-project",
        "example-project",
        "--profile",
        fixture.profilePath,
        "--definition",
        fixture.definitionPath,
        "--apply",
        "--resume",
        "--json",
      );
      assert.equal(replay.exitCode, 0, replay.stdout + replay.stderr);
      assert.deepEqual(JSON.parse(replay.stdout).operations, []);
      assert.deepEqual(
        await readFile(join(mirror, "Programme Notice.txt")),
        payload,
      );
      for (const replacement of ["file", "symlink"] as const) {
        await rm(mirror, { recursive: true, force: true });
        if (replacement === "file") await writeFile(mirror, "foreign content");
        else await symlink(fixture.stateRoot, mirror);
        const refused = await runCli(...auditArgs);
        assert.equal(refused.exitCode, 1, refused.stdout + refused.stderr);
        assert.equal(
          JSON.parse(refused.stdout).findings.find(
            (finding: { ruleId: string }) =>
              finding.ruleId === "RP-IMPORTS-001",
          )?.status,
          "fail",
        );
      }
    });
  }

  it("selects JSON at Definition cutover and audits mixed names until retirement", async () => {
    const fixture = await seededFixture("ureca");
    const metadata = [
      "definition",
      "sourceRegister",
      "taskRegister",
      "researchMap",
      "deliverableRegister",
    ] as const;
    const originals = new Map<string, string>();
    for (const name of metadata) {
      const source = await readFile(
        join(fixture.projectRoot, researchProjectControlPaths[name]),
        "utf8",
      );
      originals.set(researchProjectControlPaths[name], source);
      if (name === "definition") continue;
      await writeFile(
        join(fixture.projectRoot, researchProjectJsonControlPaths[name]),
        `${JSON.stringify(parse(source), null, 2)}\n`,
      );
    }
    const staged = await readResearchProjectAuthority(fixture.projectRoot);
    assert.equal(staged.kind, "legacy-yaml");
    const args = [
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--json",
    ];
    const stageAudit = await runCli(...args);
    assert.equal(stageAudit.exitCode, 1, stageAudit.stdout + stageAudit.stderr);
    assert.equal(
      JSON.parse(stageAudit.stdout).findings.find(
        (finding: { ruleId: string }) => finding.ruleId === "RP-ADMIN-001",
      )?.status,
      "fail",
    );
    const definition = parse(staged.definitionSource ?? "");
    definition.contract_version = 4;
    await writeFile(
      join(fixture.projectRoot, researchProjectJsonControlPaths.definition),
      `${JSON.stringify(definition, null, 2)}\n`,
    );
    assert.equal(
      (await readResearchProjectAuthority(fixture.projectRoot)).kind,
      "json",
    );
    const mixed = await runCli(...args);
    assert.equal(mixed.exitCode, 1, mixed.stdout + mixed.stderr);
    for (const [path, source] of originals) {
      assert.equal(
        await readFile(join(fixture.projectRoot, path), "utf8"),
        source,
      );
      await rm(join(fixture.projectRoot, path));
    }
    const refresh = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--apply",
      "--json",
    );
    assert.equal(refresh.exitCode, 0, refresh.stdout + refresh.stderr);
    const clean = await runCli(...args);
    assert.equal(clean.exitCode, 0, clean.stdout + clean.stderr);
    assert.equal(JSON.parse(clean.stdout).contractVersion, 4);
    assert.equal(
      await readFile(
        join(fixture.projectRoot, researchProjectJsonControlPaths.taskRegister),
        "utf8",
      ),
      '{\n  "tasks": []\n}\n',
    );
  });

  it("fails a present mirror without a binding and preserves imported bytes", async () => {
    const fixture = await seededFixture("ureca");
    const mirror = join(fixture.projectRoot, "NTULearn");
    await mkdir(mirror);
    await writeFile(join(mirror, "Retained.txt"), "original bytes");
    const audit = await runCli(
      "audit",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--json",
    );
    assert.equal(audit.exitCode, 3, audit.stdout + audit.stderr);
    const report = JSON.parse(audit.stdout);
    assert.equal(
      report.findings.find(
        (finding: { ruleId: string }) => finding.ruleId === "RP-IMPORTS-001",
      )?.status,
      "fail",
    );
    assert.equal(
      await readFile(join(mirror, "Retained.txt"), "utf8"),
      "original bytes",
    );
  });
});

describe("retained v3 Research seed resume", () => {
  for (const representation of ["JSON text", "flow YAML"] as const) {
    it(`resumes interrupted v3 ${representation} with identical retained metadata and plan`, async () => {
      const fixture = await setupFixture();
      const original = await readFile(fixture.definitionPath, "utf8");
      const source =
        representation === "JSON text"
          ? JSON.stringify(parse(original))
          : "{contract_version: 3, project: {key: example-project, folder: Example Project, title: Synthetic project, status: active}, profile: ureca, evidence: {identity: owner-supplied, confirmation: unresolved}}\n";
      await writeFile(fixture.definitionPath, source);
      const config = await loadLocalConfig(fixture.configPath);
      assert.ok("activeSemester" in config);
      const plan = createResearchProjectSeedPlan({
        target: resolveConfiguredResearchProject(config, "example-project"),
        profile: await readFile(fixture.profilePath, "utf8"),
        definition: source,
        contract: await loadResearchProjectContract(),
      });
      assert.equal(plan.contractVersion, 3);
      let interrupted = false;
      await assert.rejects(
        seedMountedResearchProject(config, plan, "apply", {
          checkpoint: async ({ checkpoint }) => {
            if (!interrupted && checkpoint === "during-publication") {
              interrupted = true;
              throw new Error("synthetic v3 retained-plan interruption");
            }
          },
        }),
        /synthetic v3 retained-plan interruption/u,
      );
      const args = [
        "seed",
        "--config",
        fixture.configPath,
        "--research-project",
        "example-project",
        "--profile",
        fixture.profilePath,
        "--definition",
        fixture.definitionPath,
        "--apply",
      ];
      const pending = await runCli(...args, "--json");
      assert.equal(pending.exitCode, 1, pending.stdout + pending.stderr);
      assert.equal(JSON.parse(pending.stdout).outcome, "safely-resumable");
      const resumed = await runCli(...args, "--resume", "--json");
      assert.equal(resumed.exitCode, 0, resumed.stdout + resumed.stderr);
      assert.equal(JSON.parse(resumed.stdout).outcome, "completed");
      const before = await readFile(
        join(fixture.projectRoot, researchProjectControlPaths.definition),
        "utf8",
      );
      const repeat = await runCli(...args, "--resume", "--json");
      assert.equal(repeat.exitCode, 0, repeat.stdout + repeat.stderr);
      assert.deepEqual(JSON.parse(repeat.stdout).operations, []);
      assert.equal(
        await readFile(
          join(fixture.projectRoot, researchProjectControlPaths.definition),
          "utf8",
        ),
        before,
      );
      assert.equal(before, source);
      assert.ok(
        !(await readdir(join(fixture.projectRoot, "00 Project Admin"))).some(
          (name) => name.endsWith(".json"),
        ),
      );
      const audit = await runCli(
        "audit",
        "--config",
        fixture.configPath,
        "--research-project",
        "example-project",
        "--json",
      );
      assert.equal(audit.exitCode, 0, audit.stdout + audit.stderr);
    });
  }
});

async function seededFixture(profile: "ureca" | "generic") {
  const fixture = await setupFixture({ generic: profile === "generic" });
  const seeded = await runCli(
    "seed",
    "--config",
    fixture.configPath,
    "--research-project",
    "example-project",
    "--profile",
    fixture.profilePath,
    "--definition",
    fixture.definitionPath,
    "--apply",
    "--json",
  );
  assert.equal(seeded.exitCode, 0, seeded.stdout + seeded.stderr);
  return fixture;
}

async function setupFixture(
  options: { existing?: boolean; generic?: boolean } = {},
) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-research-cli-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const researchRoot = join(driveMount, "Modules", "Research");
  const projectRoot = join(researchRoot, "Example Project");
  await mkdir(options.existing === false ? researchRoot : projectRoot, {
    recursive: true,
  });
  await mkdir(stateRoot);
  if (options.existing !== false)
    await writeFile(join(projectRoot, "Icon\r"), "");
  const configPath = join(root, "academic-os.config.json");
  await writeFile(
    configPath,
    `${JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: { root: "Modules/Y2S1", status: "active", modules: [] },
      },
      research: {
        root: "Modules/Research",
        projects: {
          "example-project": {
            folder: "Example Project",
            status: "active",
            ...(options.generic ? {} : { profile: "ureca" }),
          },
        },
      },
    })}\n`,
  );
  const profilePath = join(root, "profile.md");
  const definitionPath = join(root, "definition.yaml");
  await writeFile(
    profilePath,
    validProfile(options.generic ? "generic" : "ureca"),
  );
  await writeFile(
    definitionPath,
    `contract_version: 3
project:
  key: example-project
  folder: Example Project
  title: Synthetic project
  status: active
profile: ${options.generic ? "generic" : "ureca"}
evidence:
  identity: owner-supplied
  confirmation: unresolved
`,
  );
  return {
    root,
    configPath,
    profilePath,
    definitionPath,
    projectRoot,
    researchRoot,
    stateRoot,
  };
}

function validProfile(profile: "generic" | "ureca" = "ureca"): string {
  return `# Example Project — Synthetic project

## Identity

| Field | Value | Evidence |
| --- | --- | --- |
| Project key | example-project | owner-supplied |
| Folder | Example Project | owner-supplied |
| Title | Synthetic project | owner-supplied |
| Status | active | owner-supplied |
| Programme profile | ${profile} | official-source |

## Purpose and Questions

No research claim.

## Programme

Synthetic profile coverage.

## Supervision

| Field | Value | Evidence |
| --- | --- | --- |

## Deliverables

| Deliverable | Requirement | Evidence |
| --- | --- | --- |

## Source Authority

| Rank | Source | Role | Governs | Evidence |
| --- | --- | --- | --- | --- |

## Workspaces

| Workspace | Purpose | Pointer |
| --- | --- | --- |
| Research | Disposable mounted tree | \`70 Research/\` |

## Known Gaps

| Gap | Consequence | Next evidence |
| --- | --- | --- |
| Content accuracy | Not tested here | unresolved |
`;
}

function meetingSeedArguments(
  fixture: Awaited<ReturnType<typeof setupFixture>>,
  manifestPath: string,
): string[] {
  return [
    "seed",
    "--config",
    fixture.configPath,
    "--research-project",
    "example-project",
    "--profile",
    fixture.profilePath,
    "--definition",
    fixture.definitionPath,
    "--initial-files-manifest",
    manifestPath,
  ];
}

async function writeIntakeManifest(
  root: string,
  files: readonly ResearchProjectInitialFile[],
  policyVersion = 2,
): Promise<string> {
  const rows = [];
  for (const [index, file] of files.entries()) {
    const source = `intake-${index}.payload`;
    const bytes =
      file.encoding === "utf8"
        ? Buffer.from(file.contents, "utf8")
        : Buffer.from(file.contentsBase64, "base64");
    await writeFile(join(root, source), bytes);
    rows.push({
      destination: file.destination,
      source,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      encoding: file.encoding,
    });
  }
  const path = join(root, "initial-files.json");
  await writeFile(
    path,
    JSON.stringify({ schemaVersion: policyVersion, files: rows }),
  );
  return path;
}

async function assertIntakeBytes(
  projectRoot: string,
  files: readonly ResearchProjectInitialFile[],
): Promise<void> {
  for (const file of files) {
    const expected =
      file.encoding === "utf8"
        ? Buffer.from(file.contents, "utf8")
        : Buffer.from(file.contentsBase64, "base64");
    assert.deepEqual(
      await readFile(join(projectRoot, file.destination)),
      expected,
      file.destination,
    );
  }
}

async function onlyJournal(
  stateRoot: string,
): Promise<{ path: string; bytes: Buffer }> {
  const root = join(stateRoot, "journals", "seeds");
  const entries = await readdir(root);
  assert.equal(entries.length, 1);
  const path = join(root, entries[0] ?? "missing");
  return { path, bytes: await readFile(path) };
}

async function assertSavedPolicyBinding(
  fixture: Awaited<ReturnType<typeof setupFixture>>,
  target: string[],
  mutation: "add-v2" | "remove-v2",
): Promise<void> {
  const original = await onlyJournal(fixture.stateRoot);
  const entries = await readdir(fixture.projectRoot, {
    recursive: true,
    withFileTypes: true,
  });
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile())
      .map(async (entry) => {
        const path = join(entry.parentPath, entry.name);
        return { path, bytes: await readFile(path) };
      }),
  );
  try {
    for (const recomputeDigest of [false, true]) {
      const events = original.bytes
        .toString("utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      if (mutation === "add-v2") events[0].plan.intakePolicyVersion = 2;
      else delete events[0].plan.intakePolicyVersion;
      if (recomputeDigest)
        events[0].planDigest = createHash("sha256")
          .update(JSON.stringify(events[0].plan))
          .digest("hex");
      const changed = `${events.map((event) => JSON.stringify(event)).join("\n")}\n`;
      await writeFile(original.path, changed);
      const refused = await runCli(...target, "--apply", "--resume", "--json");
      assert.equal(refused.exitCode, 1, refused.stdout);
      assert.match(
        JSON.parse(refused.stdout).evidence.join(" "),
        recomputeDigest
          ? /approved plan changed/u
          : /stored plan does not match its recorded digest/u,
      );
      assert.equal(await readFile(original.path, "utf8"), changed);
      assert.deepEqual(
        (await readdir(fixture.projectRoot, { recursive: true })).sort(),
        entries
          .map((entry) =>
            join(entry.parentPath, entry.name).slice(
              fixture.projectRoot.length + 1,
            ),
          )
          .sort(),
      );
      for (const file of files)
        assert.deepEqual(await readFile(file.path), file.bytes, file.path);
    }
  } finally {
    await writeFile(original.path, original.bytes);
  }
}
