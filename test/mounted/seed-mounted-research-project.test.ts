import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  access,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  type AcademicConfig,
  resolveConfiguredResearchProject,
} from "../../src/config/index.js";
import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";
import { seedMountedResearchProject } from "../../src/mounted/index.js";
import {
  auditProjectedResearchProjectSeedTarget,
  auditResearchProjectSeedRoot,
} from "../../src/mounted/research-project-seed-target-state.js";
import {
  createResearchProjectSeedPlan,
  type ResearchProjectInitialFile,
  type ResearchProjectInitialIntake,
} from "../../src/seed/index.js";
import {
  initialMeetingNote,
  initialMeetingNotePath,
  initialSchedulePath,
  researchMeetingInitialFiles,
} from "../support/research-meeting-intake.js";
import { recordResearchBehaviorEvidence } from "../support/rule-evidence.js";
import { seedOwnershipTests } from "../support/seed-ownership.js";
import { assertSeedPartialRootIdentity } from "../support/seed-partial-root-identity.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

describe("seedMountedResearchProject", () => {
  it("adds to a partial root whose inode exceeds numeric precision", async () => {
    const fixture = await researchSeedFixture({ existing: false });
    await assertSeedPartialRootIdentity({
      kind: "research-project",
      config: fixture.config,
      plan: fixture.plan,
      targetRoot: fixture.projectRoot,
    });
  });

  seedOwnershipTests(async () => {
    const fixture = await researchSeedFixture({ existing: false });
    return {
      parentRoot: fixture.researchRoot,
      targetRoot: fixture.projectRoot,
      stateRoot: fixture.stateRoot,
      directoryPath:
        fixture.plan.operations.find(
          (operation) => operation.kind === "directory",
        )?.path ?? "missing",
      filePath:
        fixture.plan.operations.find((operation) => operation.kind === "file")
          ?.path ?? "missing",
      run: (options) =>
        seedMountedResearchProject(
          fixture.config,
          fixture.plan,
          "apply",
          options,
        ),
    };
  });

  it("refuses a nested link before publishing a staged project", async () => {
    const fixture = await researchSeedFixture({ existing: false });
    const report = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
      {
        checkpoint: async ({ checkpoint, operation }) => {
          if (
            checkpoint !== "during-staging" ||
            operation?.path !== "70 Research"
          )
            return;
          const stage = (await onlyResearchJournal(fixture.stateRoot))[0]
            ?.stagingRoot;
          assert.ok(stage);
          await symlink(
            fixture.stateRoot,
            join(stage, operation.path, "link"),
            "dir",
          );
        },
      },
    );
    assert.match(
      report.evidence.join(" "),
      /symbolic links: 70 Research\/link/u,
    );
    await assert.rejects(lstat(fixture.projectRoot), { code: "ENOENT" });
  });

  it("previews, applies, preserves Finder metadata, and repeats as a no-op", async () => {
    const fixture = await researchSeedFixture();

    const preview = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "preview",
    );
    assert.equal(preview.outcome, "preview");
    assert.ok(preview.operations.length > 0);
    assert.deepEqual(await readdir(fixture.projectRoot), ["Icon\r"]);

    const applied = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
    );
    assert.equal(applied.outcome, "completed");
    assert.deepEqual(applied.project, {
      key: "ureca-y2",
      folder: "URECA Y2",
    });
    await access(join(fixture.projectRoot, "70 Research", "20 Research Notes"));
    assert.equal(
      await readFile(join(fixture.projectRoot, "Icon\r"), "utf8"),
      "",
    );

    const repeated = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(repeated.outcome, "completed");
    assert.deepEqual(repeated.operations, []);

    const journal = await onlyResearchJournal(fixture.stateRoot);
    assert.equal(journal[0]?.target.kind, "research-project");
    assert.equal(journal[0]?.target.projectKey, "ureca-y2");
    assert.equal(journal[0]?.preconditions.contractVersion, 4);
    assert.equal(journal.at(-1)?.outcome, "completed");
  });

  it("blocks unexpected project-root content before writing", async () => {
    const fixture = await researchSeedFixture();
    await writeFile(join(fixture.projectRoot, "loose-note.md"), "keep me\n");

    const report = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
    );

    assert.equal(report.outcome, "blocked");
    assert.match(report.evidence.join("\n"), /Unexpected root content/u);
    assert.equal(
      await readFile(join(fixture.projectRoot, "loose-note.md"), "utf8"),
      "keep me\n",
    );
    const mounted = await readdir(fixture.projectRoot, { recursive: true });
    recordResearchBehaviorEvidence("RP-SEED-002", () => {
      assert.equal(report.outcome, "blocked");
      assert.equal(report.operations.length, fixture.plan.operations.length);
      assert.deepEqual(mounted.sort(), ["Icon\r", "loose-note.md"]);
    });
  });

  it("preserves an empty project appearing before its exclusive root claim", async () => {
    const fixture = await researchSeedFixture({ existing: false });
    let inode: number | undefined;
    const report = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
      {
        checkpoint: async ({ checkpoint }) => {
          if (checkpoint === "during-publication" && inode === undefined) {
            await mkdir(fixture.projectRoot);
            inode = (await lstat(fixture.projectRoot)).ino;
          }
        },
      },
    );
    assert.equal(report.outcome, "blocked");
    assert.equal((await lstat(fixture.projectRoot)).ino, inode);
    assert.deepEqual(await readdir(fixture.projectRoot), []);
  });

  it("claims an absent project exclusively and publishes additively", async () => {
    const fixture = await researchSeedFixture({ existing: false });

    const report = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
    );

    assert.equal(report.outcome, "completed");
    await access(join(fixture.projectRoot, "AGENTS.md"));
    assert.equal(
      (await readdir(fixture.stateRoot)).some((name) =>
        name.startsWith(".academic-os-stage-"),
      ),
      false,
    );
  });

  it("ignores a valid stage belonging to a longer research-project key", async () => {
    const fixture = await researchSeedFixture();
    const otherStage = join(
      fixture.researchRoot,
      `.academic-os-stage-research-ureca-y2-extension-${randomUUID()}`,
    );
    await mkdir(otherStage);

    const report = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "preview",
    );

    assert.equal(report.outcome, "preview");
    await access(otherStage);
  });

  it("resumes a synthetic publication interruption without replacing existing metadata", async () => {
    const fixture = await researchSeedFixture();
    let interrupted = false;
    await assert.rejects(
      seedMountedResearchProject(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint }) => {
          if (!interrupted && checkpoint === "during-publication") {
            interrupted = true;
            throw new Error("synthetic research publication interruption");
          }
        },
      }),
      /synthetic research publication interruption/u,
    );

    const inspected = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
    );
    assert.equal(inspected.outcome, "safely-resumable");
    const resumed = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(resumed.outcome, "completed");
    assert.equal(
      await readFile(join(fixture.projectRoot, "Icon\r"), "utf8"),
      "",
    );
  });

  it("refuses to apply a seed to an inactive project", async () => {
    const fixture = await researchSeedFixture();
    if (fixture.config.research === undefined)
      assert.fail("fixture lacks research");
    fixture.config.research.projects["ureca-y2"] = {
      ...fixture.config.research.projects["ureca-y2"],
      folder: "URECA Y2",
      status: "inactive",
    };

    await assert.rejects(
      seedMountedResearchProject(fixture.config, fixture.plan, "apply"),
      /inactive and read-only/u,
    );
    assert.deepEqual(await readdir(fixture.projectRoot), ["Icon\r"]);
  });

  it("previews binary intake without exposing bytes and writes exact bytes", async () => {
    const note = "10 Source Materials/20 Core Sources/template.md";
    const contents = "Example {{VALUE}} and <TODO: bibliography>.\n";
    const fixture = await researchSeedFixture({
      initialIntake: {
        policyVersion: 1,
        files: [
          {
            destination: "10 Source Materials/20 Core Sources/source.pdf",
            encoding: "binary",
            contentsBase64: "AP8KgEE=",
          },
          { destination: note, encoding: "utf8", contents },
        ],
      },
    });

    const preview = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "preview",
    );
    assert.deepEqual(
      preview.operations,
      fixture.plan.operations.map(({ kind, path }) => ({ kind, path })),
    );
    assert.deepEqual(
      preview.operations.find(({ path }) => path.endsWith("source.pdf")),
      {
        kind: "file",
        path: "10 Source Materials/20 Core Sources/source.pdf",
      },
    );
    assert.equal(preview.outcome, "preview");
    assert.doesNotMatch(
      JSON.stringify(preview),
      /AP8KgEE=|TODO: bibliography/u,
    );

    const applied = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
    );
    assert.equal(applied.outcome, "completed");
    assert.deepEqual(
      await readFile(
        join(
          fixture.projectRoot,
          "10 Source Materials",
          "20 Core Sources",
          "source.pdf",
        ),
      ),
      Buffer.from([0, 255, 10, 128, 65]),
    );
    assert.deepEqual(
      await readFile(join(fixture.projectRoot, note)),
      Buffer.from(contents),
    );
    const journal = await onlyResearchJournal(fixture.stateRoot);
    const startedPlan = journal[0]?.plan as
      | { operations?: Array<{ path?: string; contentsBase64?: string }> }
      | undefined;
    assert.equal(
      startedPlan?.operations?.find(({ path }) => path?.endsWith("source.pdf"))
        ?.contentsBase64,
      "AP8KgEE=",
    );
  });

  it("refuses an intake conflict before creating any planned file", async () => {
    const fixture = await researchSeedFixture({
      initialIntake: {
        policyVersion: 1,
        files: [
          {
            destination: "10 Source Materials/20 Core Sources/source.pdf",
            encoding: "binary",
            contentsBase64: "AP8=",
          },
        ],
      },
    });
    const core = join(
      fixture.projectRoot,
      "10 Source Materials",
      "20 Core Sources",
    );
    await mkdir(core, { recursive: true });
    await writeFile(join(core, "source.pdf"), Buffer.from([1, 2, 3]));

    const report = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
    );

    assert.equal(report.outcome, "blocked");
    assert.match(report.evidence.join("\n"), /conflicts with/u);
    await assert.rejects(access(join(fixture.projectRoot, "AGENTS.md")));
    assert.deepEqual(
      await readFile(join(core, "source.pdf")),
      Buffer.from([1, 2, 3]),
    );
  });

  it("binds binary intake bytes into the resumable plan digest", async () => {
    const fixture = await researchSeedFixture({
      initialIntake: {
        policyVersion: 1,
        files: [
          {
            destination: "10 Source Materials/20 Core Sources/source.pdf",
            encoding: "binary",
            contentsBase64: "AP8=",
          },
        ],
      },
    });
    let interrupted = false;
    await assert.rejects(
      seedMountedResearchProject(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint }) => {
          if (!interrupted && checkpoint === "before-staging") {
            interrupted = true;
            throw new Error("synthetic intake interruption");
          }
        },
      }),
      /synthetic intake interruption/u,
    );
    const changedPlan = structuredClone(fixture.plan);
    const source = changedPlan.operations.find(({ path }) =>
      path.endsWith("source.pdf"),
    );
    if (source === undefined) assert.fail("fixture lacks initial file");
    source.contentsBase64 = "AQI=";

    const changed = await seedMountedResearchProject(
      fixture.config,
      changedPlan,
      "apply",
      { resume: true },
    );
    assert.equal(changed.outcome, "blocked");
    assert.match(changed.evidence.join("\n"), /approved plan changed/u);

    const resumed = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(resumed.outcome, "completed");
  });

  it("audits planned binary-encoded Meeting notes and reads actual staged and published notes", async () => {
    const files = researchMeetingInitialFiles().map(
      (file): ResearchProjectInitialFile =>
        file.destination === initialMeetingNotePath
          ? {
              destination: file.destination,
              encoding: "binary",
              contentsBase64:
                Buffer.from(initialMeetingNote).toString("base64"),
            }
          : file,
    );
    const fixture = await researchSeedFixture({
      existing: false,
      initialIntake: { policyVersion: 2, files },
    });
    const project = resolveConfiguredResearchProject(
      fixture.config,
      "ureca-y2",
    );
    const target = {
      kind: "research-project" as const,
      projectKey: project.key,
      folder: project.folder,
      parentRoot: fixture.researchRoot,
      projectRoot: fixture.projectRoot,
    };
    assert.deepEqual(
      await auditProjectedResearchProjectSeedTarget({
        target,
        project,
        plan: fixture.plan,
      }),
      [],
    );
    const applied = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
    );
    assert.equal(applied.outcome, "completed", applied.evidence.join(" "));
    assert.deepEqual(
      await auditResearchProjectSeedRoot({
        root: fixture.projectRoot,
        project,
      }),
      [],
    );
    await writeFile(
      join(fixture.projectRoot, initialMeetingNotePath),
      initialMeetingNote.replace("status: planned", "status: invalid"),
    );
    const failed = await auditResearchProjectSeedRoot({
      root: fixture.projectRoot,
      project,
    });
    assert.match(
      failed.join(" "),
      /Meeting.md status must be scaffold, planned/u,
    );
    assert.doesNotMatch(failed.join(" "), /No readable meeting note/u);
  });

  it("resumes a staged complete Meeting only with the same policy and exact approved bytes", async () => {
    const files = researchMeetingInitialFiles();
    const fixture = await researchSeedFixture({
      existing: false,
      initialIntake: { policyVersion: 2, files },
    });
    await assert.rejects(
      seedMountedResearchProject(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint }) => {
          if (checkpoint === "before-publication")
            throw new Error("synthetic complete Meeting interruption");
        },
      }),
      /synthetic complete Meeting interruption/u,
    );
    await assert.rejects(access(fixture.projectRoot));
    const changed = structuredClone(fixture.plan);
    const schedule = changed.operations.find(
      ({ path }) => path === initialSchedulePath,
    );
    assert.ok(schedule);
    schedule.contents = `${schedule.contents ?? ""}\nChanged approved bytes.\n`;
    const refused = await seedMountedResearchProject(
      fixture.config,
      changed,
      "apply",
      { resume: true },
    );
    assert.equal(refused.outcome, "blocked");
    assert.match(refused.evidence.join(" "), /approved plan changed/u);
    const changedPolicy = structuredClone(fixture.plan);
    delete changedPolicy.intakePolicyVersion;
    const refusedPolicy = await seedMountedResearchProject(
      fixture.config,
      changedPolicy,
      "apply",
      { resume: true },
    );
    assert.equal(refusedPolicy.outcome, "blocked");
    assert.match(refusedPolicy.evidence.join(" "), /approved plan changed/u);
    await assert.rejects(access(fixture.projectRoot));
    const resumed = await seedMountedResearchProject(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(resumed.outcome, "completed", resumed.evidence.join(" "));
    for (const file of files) {
      assert.deepEqual(
        await readFile(join(fixture.projectRoot, file.destination)),
        file.encoding === "utf8"
          ? Buffer.from(file.contents)
          : Buffer.from(file.contentsBase64, "base64"),
      );
    }
    assert.deepEqual(await readdir(fixture.researchRoot), ["URECA Y2"]);
  });
});

async function researchSeedFixture(
  options: {
    existing?: boolean;
    initialIntake?: ResearchProjectInitialIntake;
  } = {},
) {
  const root = await mkdtemp(join(tmpdir(), "academic-os-research-seed-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const researchRoot = join(driveMount, "Modules", "Research");
  const projectRoot = join(researchRoot, "URECA Y2");
  await mkdir(options.existing === false ? researchRoot : projectRoot, {
    recursive: true,
  });
  await mkdir(stateRoot);
  if (options.existing !== false) {
    await writeFile(join(projectRoot, "Icon\r"), "");
  }
  const config: AcademicConfig = {
    driveMount,
    stateRoot,
    activeSemester: "Y2S1",
    semesters: {
      Y2S1: { root: "Modules/Y2S1", status: "active", modules: [] },
    },
    research: {
      root: "Modules/Research",
      projects: {
        "ureca-y2": {
          folder: "URECA Y2",
          status: "active",
          profile: "ureca",
          taskListTitle: "URECA Y2",
        },
      },
    },
  };
  const contract = await loadResearchProjectContract();
  const definition = JSON.stringify({
    contract_version: 4,
    project: {
      key: "ureca-y2",
      folder: "URECA Y2",
      title: "Example research project",
      status: "active",
    },
    profile: "ureca",
    evidence: { identity: "owner-supplied", confirmation: "unresolved" },
  });
  const plan = createResearchProjectSeedPlan({
    target: {
      key: "ureca-y2",
      root: "Modules/Research",
      folder: "URECA Y2",
      status: "active",
      profile: "ureca",
      taskListTitle: "URECA Y2",
    },
    profile: validResearchProfile(),
    definition,
    contract,
    ...(options.initialIntake === undefined
      ? {}
      : { initialIntake: options.initialIntake }),
  });
  return { config, plan, projectRoot, researchRoot, stateRoot };
}

function validResearchProfile(): string {
  return `# URECA Y2 — Example research project

## Identity

| Field | Value | Evidence |
| --- | --- | --- |
| Project key | ureca-y2 | owner-supplied |
| Folder | URECA Y2 | owner-supplied |
| Title | Example research project | owner-supplied |
| Status | active | owner-supplied |
| Programme profile | ureca | official-source |

## Purpose and Questions

No research question is asserted by this fixture.

## Programme

Synthetic URECA-profile coverage only.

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
| Research | Disposable fixture | \`70 Research/\` |

## Known Gaps

| Gap | Consequence | Next evidence |
| --- | --- | --- |
| Content accuracy | Outside this structural test | unresolved |
`;
}

async function onlyResearchJournal(stateRoot: string): Promise<JournalEvent[]> {
  const directory = join(stateRoot, "journals", "seeds");
  const entries = await readdir(directory);
  assert.equal(entries.length, 1);
  return (await readFile(join(directory, entries[0] ?? "missing"), "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as JournalEvent);
}

interface JournalEvent {
  stagingRoot?: string;
  plan?: unknown;
  target: { kind?: string; projectKey?: string };
  preconditions: { contractVersion: number | "unavailable" };
  outcome?: string;
}
