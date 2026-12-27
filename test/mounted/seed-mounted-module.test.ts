import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  access,
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";

import {
  type SeedExecutionCheckpoint,
  seedMountedModule,
} from "../../src/mounted/index.js";
import { createModuleSeedPlan } from "../../src/seed/index.js";
import { testModuleContract } from "../fixtures/module-contract.js";
import {
  flatModuleDefinition,
  validModuleControls,
} from "../fixtures/module-controls.js";

import { assertSeedPartialRootIdentity } from "../support/seed-partial-root-identity.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

const interruptionPoints: SeedExecutionCheckpoint[] = [
  "during-staging",
  "during-publication",
  "after-publication",
];

describe("seedMountedModule", () => {
  it("adds to a partial root whose inode exceeds numeric precision", async () => {
    const fixture = await mountedSeedFixture();
    await assertSeedPartialRootIdentity({
      kind: "module",
      config: fixture.config,
      plan: fixture.plan,
      targetRoot: join(fixture.semesterRoot, "MH2100"),
    });
  });

  for (const interruptionPoint of interruptionPoints) {
    it(`resumes safely after interruption ${interruptionPoint}`, async () => {
      const fixture = await mountedSeedFixture();
      let interrupted = false;

      await assert.rejects(
        seedMountedModule(fixture.config, fixture.plan, "apply", {
          checkpoint: async ({ checkpoint }) => {
            if (!interrupted && checkpoint === interruptionPoint) {
              interrupted = true;
              throw new Error(`synthetic interruption ${interruptionPoint}`);
            }
          },
        }),
        new RegExp(`synthetic interruption ${interruptionPoint}`, "u"),
      );

      if (interruptionPoint !== "after-publication") {
        await assert.rejects(
          access(join(fixture.semesterRoot, "MH2100")),
          /ENOENT/u,
        );
        assert.equal(
          (await readdir(fixture.stateRoot)).filter((name) =>
            name.startsWith(".academic-os-stage-"),
          ).length,
          1,
        );
      }

      const inspected = await seedMountedModule(
        fixture.config,
        fixture.plan,
        "apply",
      );
      assert.equal(inspected.outcome, "safely-resumable");
      assert.match(inspected.evidence.join("\n"), /completed/u);
      assert.match(inspected.evidence.join("\n"), /remaining/u);

      const resumed = await seedMountedModule(
        fixture.config,
        fixture.plan,
        "apply",
        { resume: true },
      );
      assert.equal(resumed.outcome, "completed");
      assert.deepEqual(resumed.operations, []);
      assert.deepEqual(await readdir(fixture.semesterRoot), ["MH2100"]);
      const target = join(fixture.semesterRoot, "MH2100");
      assert.deepEqual(
        (await readdir(target, { recursive: true })).sort(),
        fixture.plan.operations.map(({ path }) => path).sort(),
      );
      for (const operation of fixture.plan.operations) {
        if (operation.kind === "file")
          assert.equal(
            await readFile(join(target, operation.path), "utf8"),
            operation.contents,
            operation.path,
          );
      }

      const repeated = await seedMountedModule(
        fixture.config,
        fixture.plan,
        "apply",
        { resume: true },
      );
      assert.equal(repeated.outcome, "completed");
      assert.deepEqual(repeated.operations, []);

      const journal = await readOnlySeedJournal(fixture.stateRoot);
      assert.equal(journal[0]?.type, "started");
      assert.deepEqual(journal[0]?.plan, fixture.plan);
      assert.equal(journal[0]?.target.module, "MH2100");
      assert.equal("kind" in (journal[0]?.target ?? {}), false);
      assert.match(
        journal[0]?.stagingRoot ?? "",
        /\.academic-os-stage-[0-9a-f]{64}-[0-9a-f-]+$/u,
      );
      assert.equal(journal[0]?.preconditions?.contractVersion, 10);
      assert.equal(journal.at(-1)?.outcome, "completed");
    });
  }

  it("preserves an empty target appearing immediately before publication", async () => {
    const fixture = await mountedSeedFixture();
    const target = join(fixture.semesterRoot, "MH2100");
    let inode: number | undefined;
    const report = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      {
        checkpoint: async ({ checkpoint }) => {
          if (checkpoint === "during-publication" && inode === undefined) {
            await mkdir(target);
            inode = (await lstat(target)).ino;
          }
        },
      },
    );
    assert.equal(report.outcome, "blocked");
    assert.equal((await lstat(target)).ino, inode);
    assert.deepEqual(await readdir(target), []);
    assert.equal(
      (await readOnlySeedJournal(fixture.stateRoot)).some(
        ({ type }) => type === "root-claimed",
      ),
      false,
    );
  });

  it("resumes additive publication only into its durably claimed root", async () => {
    const fixture = await mountedSeedFixture();
    const target = join(fixture.semesterRoot, "MH2100");
    await assert.rejects(
      seedMountedModule(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint, operation }) => {
          if (checkpoint === "during-publication" && operation !== undefined)
            throw new Error("synthetic claimed-root interruption");
        },
      }),
      /synthetic claimed-root interruption/u,
    );
    const inode = (await lstat(target)).ino;
    const events = await readOnlySeedJournal(fixture.stateRoot);
    assert.equal(
      events.filter(({ type }) => type === "root-claimed").length,
      1,
    );
    assert.equal(
      (await seedMountedModule(fixture.config, fixture.plan, "apply")).outcome,
      "safely-resumable",
    );
    assert.equal(
      (
        await seedMountedModule(fixture.config, fixture.plan, "apply", {
          resume: true,
        })
      ).outcome,
      "completed",
    );
    assert.equal((await lstat(target)).ino, inode);
    assert.equal(
      (await readOnlySeedJournal(fixture.stateRoot)).filter(
        ({ type }) => type === "root-claimed",
      ).length,
      1,
    );
  });

  it("refuses an interrupted target with no recorded root claim", async () => {
    const fixture = await interruptedPublicationFixture(false);
    const target = join(fixture.semesterRoot, "MH2100");
    await mkdir(target);
    const inode = (await lstat(target)).ino;
    const report = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(report.outcome, "blocked");
    assert.match(report.evidence.join("\n"), /root claim/u);
    assert.equal((await lstat(target)).ino, inode);
    assert.deepEqual(await readdir(target), []);
  });

  it("refuses a missing claimed root before offering resume", async () => {
    const fixture = await interruptedPublicationFixture();
    const target = join(fixture.semesterRoot, "MH2100");
    await rm(target, { recursive: true });
    for (const resume of [false, true]) {
      const report = await seedMountedModule(
        fixture.config,
        fixture.plan,
        "apply",
        { resume },
      );
      assert.equal(report.outcome, "blocked");
      assert.match(report.evidence.join("\n"), /root claim/u);
      await assert.rejects(access(target), /ENOENT/u);
    }
  });

  it("rejects coerced journal enums and impossible ownership events", async () => {
    const fixture = await mountedSeedFixture();
    await assert.rejects(
      seedMountedModule(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint }) => {
          if (checkpoint === "before-publication")
            throw new Error("journal fixture interruption");
        },
      }),
      /journal fixture interruption/u,
    );
    const path = await onlyJournalPath(fixture.stateRoot);
    const source = await readFile(path, "utf8");
    const events: Record<string, unknown>[] = source
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const claim = events.find((event) => event.type === "stage-claimed");
    const receipt = events.find((event) => event.type === "entry-created");
    assert.ok(claim !== undefined && receipt !== undefined);
    const last = events.at(-1);
    const completion = events.find(
      (event) =>
        event.type === "operation-completed" && event.phase === "staging",
    );
    assert.ok(last !== undefined && completion !== undefined);
    const append = (...extra: Record<string, unknown>[]) =>
      serialize([...events, ...extra]);
    const serialize = (records: Record<string, unknown>[]) =>
      records
        .map((event, sequence) => JSON.stringify({ ...event, sequence }))
        .join("\n") + "\n";

    const malformed = [
      [
        "schema version",
        source.replaceAll('"schemaVersion":2', '"schemaVersion":1'),
      ],
      ["missing ownership", source.replace('"ownership":', '"discarded":')],
      [
        "array phase",
        source.replace('"phase":"staging"', '"phase":["staging"]'),
      ],
      [
        "array target state",
        source.replace('"targetState":"absent"', '"targetState":["absent"]'),
      ],
      [
        "array operation kind",
        source.replace('"kind":"directory"', '"kind":["directory"]'),
      ],
      [
        "array outcome",
        append({ ...last, type: "outcome", outcome: ["completed"] }),
      ],
    ] as const;
    const impossible = [
      [
        "publication completion carrying a staging generation",
        append(
          { ...last, type: "root-claimed", device: "1", inode: "1" },
          { ...completion, phase: "publication", generation: 4 },
        ),
      ],
      [
        "staging continues after removal starts",
        serialize([
          ...events.slice(0, -1),
          { ...receipt, type: "stage-entry-removing", path: "00 Module Admin" },
          last,
        ]),
      ],
      ["repeated stage claim", append(claim)],
      ["repeated entry receipt", append(receipt)],
      ["cleanup without removals", append({ ...claim, type: "stage-cleaned" })],
      [
        "new generation before cleanup",
        append({
          ...claim,
          type: "stage-planned",
          generation: 1,
          stagingRoot: "unsafe",
        }),
      ],
    ] as const;

    for (const [cases, diagnostic] of [
      [malformed, /ambiguous journal entry/u],
      [impossible, /ambiguous journal lifecycle/u],
    ] as const) {
      for (const [name, invalid] of cases) {
        assert.notEqual(invalid, source, name);
        await writeFile(path, invalid);
        const report = await seedMountedModule(
          fixture.config,
          fixture.plan,
          "apply",
          { resume: true },
        );
        assert.equal(report.outcome, "blocked", name);
        assert.match(report.evidence.join("\n"), diagnostic, name);
        assert.equal(await readFile(path, "utf8"), invalid, name);
      }
    }
    await writeFile(path, source);
    assert.equal(
      (
        await seedMountedModule(fixture.config, fixture.plan, "apply", {
          resume: true,
        })
      ).outcome,
      "completed",
    );
  });

  it("resumes interrupted exact cleanup then claims a fresh stage generation", async () => {
    const fixture = await mountedSeedFixture();
    await assert.rejects(
      seedMountedModule(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint }) => {
          if (checkpoint === "before-publication")
            throw new Error("cleanup fixture interruption");
        },
      }),
      /cleanup fixture interruption/u,
    );
    const path = await onlyJournalPath(fixture.stateRoot);
    const events: Record<string, unknown>[] = (await readFile(path, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const started = events[0];
    const receipt = events.find(
      (event) =>
        event.type === "entry-created" &&
        typeof event.operation === "object" &&
        event.operation !== null &&
        "kind" in event.operation &&
        event.operation.kind === "file",
    );
    assert.ok(started !== undefined && typeof started.stagingRoot === "string");
    assert.ok(
      receipt !== undefined &&
        typeof receipt.operation === "object" &&
        receipt.operation !== null &&
        "path" in receipt.operation &&
        typeof receipt.operation.path === "string",
    );
    await writeFile(
      path,
      JSON.stringify({
        ...receipt,
        type: "stage-entry-removing",
        path: receipt.operation.path,
        sequence: events.length,
      }) + "\n",
      { flag: "a" },
    );
    await rm(join(started.stagingRoot, receipt.operation.path));
    assert.equal(
      (await seedMountedModule(fixture.config, fixture.plan, "apply")).outcome,
      "safely-resumable",
    );
    assert.equal(
      (
        await seedMountedModule(fixture.config, fixture.plan, "apply", {
          resume: true,
        })
      ).outcome,
      "completed",
    );
    const finalEvents = await readOnlySeedJournal(fixture.stateRoot);
    assert.equal(
      finalEvents.filter((event) => event.type === "stage-claimed").length,
      2,
    );
    assert.equal(
      finalEvents.filter((event) => event.type === "stage-cleaned").length,
      2,
    );
  });

  it("refuses duplicate root claims as an ambiguous journal", async () => {
    const fixture = await mountedSeedFixture();
    await assert.rejects(
      seedMountedModule(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint, operation }) => {
          if (checkpoint === "during-publication" && operation !== undefined)
            throw new Error("synthetic claimed interruption");
        },
      }),
      /synthetic claimed interruption/u,
    );
    const events = await readOnlySeedJournal(fixture.stateRoot);
    const claim = events.find(({ type }) => type === "root-claimed");
    await writeFile(
      await onlyJournalPath(fixture.stateRoot),
      JSON.stringify({ ...claim, sequence: events.length }) + "\n",
      { flag: "a" },
    );
    const report = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(report.outcome, "blocked");
    assert.match(report.evidence.join("\n"), /ambiguous journal lifecycle/u);
  });

  for (const replacement of ["directory", "symlink"] as const) {
    it(`blocks a claimed root replaced by a ${replacement} during publication`, async () => {
      const fixture = await mountedSeedFixture();
      const target = join(fixture.semesterRoot, "MH2100");
      const parked = join(fixture.semesterRoot, "parked-synthetic-target");
      let replaced = false;
      const report = await seedMountedModule(
        fixture.config,
        fixture.plan,
        "apply",
        {
          checkpoint: async ({ checkpoint, operation }) => {
            if (
              replaced ||
              checkpoint !== "during-publication" ||
              operation === undefined
            )
              return;
            replaced = true;
            await rename(target, parked);
            if (replacement === "directory") await mkdir(target);
            else await symlink(parked, target, "dir");
          },
        },
      );
      assert.equal(report.outcome, "blocked");
      assert.match(report.evidence.join("\n"), /root claim/u);
      assert.deepEqual(await readdir(parked), [
        fixture.plan.operations[0]?.path,
      ]);
      if (replacement === "directory")
        assert.deepEqual(await readdir(target), []);
      const resumed = await seedMountedModule(
        fixture.config,
        fixture.plan,
        "apply",
        { resume: true },
      );
      assert.equal(resumed.outcome, "blocked");
    });
  }

  it("blocks changed plans, controls, targets, and ambiguous journals before continuing", async () => {
    const changedPlan = await interruptedPublicationFixture();
    const changedControls = validModuleControls();
    const differentPlan = createModuleSeedPlan({
      module: "MH2100",
      semester: "Y2S1",
      profile: (changedControls.profile ?? "").replace(
        "Multivariable calculus.",
        "Changed approved scope.",
      ),
      definition: changedControls.definition ?? "",
      contract: testModuleContract,
    });
    const changedPlanReport = await seedMountedModule(
      changedPlan.config,
      differentPlan,
      "apply",
      { resume: true },
    );
    assert.equal(changedPlanReport.outcome, "blocked");
    assert.match(
      changedPlanReport.evidence.join("\n"),
      /approved plan changed/u,
    );

    const changedControl = await interruptedPublicationFixture();
    await mkdir(
      join(changedControl.semesterRoot, "MH2100", "00 Module Admin"),
      { recursive: true },
    );
    await writeFile(
      join(
        changedControl.semesterRoot,
        "MH2100",
        "00 Module Admin",
        "00 Module Profile.md",
      ),
      "conflicting contents\n",
    );
    const changedControlReport = await seedMountedModule(
      changedControl.config,
      changedControl.plan,
      "apply",
      { resume: true },
    );
    assert.equal(changedControlReport.outcome, "blocked");
    assert.match(changedControlReport.evidence.join("\n"), /conflict/u);

    const fixture = await interruptedPublicationFixture();
    const journal = await onlyJournalPath(fixture.stateRoot);
    const source = await readFile(journal, "utf8");
    const events = source
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const secondStart = { ...events[0], sequence: events.length };
    const wrongTarget = events.map((event) =>
      JSON.stringify({
        ...event,
        target: { ...event.target, module: "MH9999" },
      }),
    );
    for (const [name, invalid, diagnostic] of [
      ["malformed JSON", source + "not-json\n", /ambiguous journal entry/u],
      [
        "second start",
        source + JSON.stringify(secondStart) + "\n",
        /journal lifecycle/u,
      ],
      ["wrong target", wrongTarget.join("\n") + "\n", /mismatched target/u],
    ] as const) {
      await writeFile(journal, invalid);
      const report = await seedMountedModule(
        fixture.config,
        fixture.plan,
        "apply",
        { resume: true },
      );
      assert.equal(report.outcome, "blocked", name);
      assert.match(report.evidence.join("\n"), diagnostic, name);
      assert.equal(await readFile(journal, "utf8"), invalid, name);
    }
  });

  it("keeps a partial seed out of the mirror while syncing changes empty file identities", async () => {
    const fixture = await mountedSeedFixture();
    const target = join(fixture.semesterRoot, "MH2100");
    await mkdir(target);
    let changed = false;
    const result = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      {
        checkpoint: async ({ checkpoint }) => {
          if (checkpoint !== "after-publication") return;
          for (const name of await readdir(fixture.semesterRoot)) {
            const admin = join(fixture.semesterRoot, name, "00 Module Admin");
            const register = join(admin, "20 Curation Register.jsonl");
            const replacement = join(admin, "empty");
            assert.equal((await readFile(register)).length, 0);
            await writeFile(replacement, "", { flag: "wx" });
            await rename(replacement, register);
            await writeFile(join(admin, "Icon\r"), "");
            changed = true;
          }
        },
      },
    );
    assert.ok(changed);
    assert.equal(result.outcome, "completed", result.evidence.join(" "));
    assert.deepEqual(await readdir(fixture.semesterRoot), ["MH2100"]);
    const path = await onlyJournalPath(fixture.stateRoot);
    const before = await readFile(path);
    const repeated = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(repeated.outcome, "completed");
    assert.deepEqual(await readFile(path), before);
  });

  it("refuses a writable state root before journal or staging effects", async () => {
    const { config, plan, stateRoot, semesterRoot } =
      await mountedSeedFixture();
    await chmod(stateRoot, 0o770);
    const result = await seedMountedModule(config, plan, "apply");
    assert.equal(result.outcome, "blocked");
    assert.match(result.evidence.join(" "), /state directory permissions/u);
    assert.deepEqual(await readdir(stateRoot), []);
    assert.deepEqual(await readdir(semesterRoot), []);
  });

  it("detects orphaned private stages and resumes a legacy mounted stage", async () => {
    const fixture = await mountedSeedFixture();
    await assert.rejects(
      seedMountedModule(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint }) => {
          if (checkpoint === "before-publication")
            throw new Error("interrupt stage");
        },
      }),
      /interrupt stage/u,
    );
    const path = await onlyJournalPath(fixture.stateRoot);
    const [first, ...rest] = (await readFile(path, "utf8")).split("\n");
    const start = JSON.parse(first ?? "") as {
      stagingRoot: string;
      ownership: { stageParent?: { device: string; inode: string } };
    };
    await chmod(start.stagingRoot, 0o750);
    const unsafe = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(unsafe.outcome, "blocked");
    assert.match(unsafe.evidence.join(" "), /stage directory permissions/u);
    await chmod(start.stagingRoot, 0o700);
    await rename(path, `${path}.parked`);
    const orphan = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(orphan.outcome, "abandoned-staging");
    await access(start.stagingRoot);
    assert.ok(start.ownership.stageParent);
    start.ownership.stageParent.inode = "0";
    const rewrite = () =>
      writeFile(path, [JSON.stringify(start), ...rest].join("\n"));
    await rewrite();
    const changed = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(changed.outcome, "blocked");
    assert.match(changed.evidence.join(" "), /ancestor identity changed/u);
    const legacy = join(
      fixture.semesterRoot,
      `.academic-os-stage-MH2100-${randomUUID()}`,
    );
    await rename(start.stagingRoot, legacy);
    start.stagingRoot = legacy;
    const { stageParent: _stageParent, ...ownership } = start.ownership;
    start.ownership = ownership;
    await rewrite();
    const resumed = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(resumed.outcome, "completed", resumed.evidence.join(" "));
    assert.deepEqual(await readdir(fixture.semesterRoot), ["MH2100"]);
  });

  it("reports and retains an abandoned staging artifact without changing it", async () => {
    const fixture = await mountedSeedFixture();
    const abandoned = join(
      fixture.semesterRoot,
      `.academic-os-stage-MH2100-${randomUUID()}`,
    );
    await mkdir(abandoned);

    const report = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );

    assert.equal(report.outcome, "abandoned-staging");
    assert.match(report.evidence.join("\n"), /no matching journal/u);
    await access(abandoned);
  });

  it("rejects a journal staging path outside the marked private directory", async () => {
    const fixture = await mountedSeedFixture();
    let interrupted = false;
    await assert.rejects(
      seedMountedModule(fixture.config, fixture.plan, "apply", {
        checkpoint: async ({ checkpoint }) => {
          if (!interrupted && checkpoint === "before-staging") {
            interrupted = true;
            throw new Error("synthetic interruption before staging");
          }
        },
      }),
      /synthetic interruption/u,
    );
    const outside = join(fixture.stateRoot, "must-not-delete");
    await mkdir(outside);
    const journalPath = await onlyJournalPath(fixture.stateRoot);
    const events = (await readFile(journalPath, "utf8"))
      .trim()
      .split("\n")
      .map((line) => {
        const event = JSON.parse(line);
        if (event.type === "started") event.stagingRoot = outside;
        return JSON.stringify(event);
      });
    await writeFile(journalPath, `${events.join("\n")}\n`);

    const report = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );

    assert.equal(report.outcome, "blocked");
    assert.match(report.evidence.join("\n"), /unsafe or ambiguous staging/u);
    assert.match(report.evidence.join("\n"), /operations remaining/u);
    await access(outside);
  });

  it("blocks projected nested conflicts before resume changes the target", async () => {
    const fixture = await interruptedPublicationFixture();
    const conflict = join(
      fixture.semesterRoot,
      "MH2100",
      "30 Assessments",
      "30 Midterms",
      "Unexpected Group",
    );
    await mkdir(conflict, { recursive: true });
    const target = join(fixture.semesterRoot, "MH2100");
    const sentinel = join(conflict, "Owner.txt");
    await writeFile(sentinel, "preserve nested Owner content\n");
    const before = (await readdir(target, { recursive: true })).sort();

    const report = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );

    assert.equal(report.outcome, "blocked");
    assert.match(report.evidence.join("\n"), /Projected/u);
    assert.deepEqual(
      (await readdir(target, { recursive: true })).sort(),
      before,
    );
    assert.equal(
      await readFile(sentinel, "utf8"),
      "preserve nested Owner content\n",
    );
  });

  it("journals a publication conflict, reports progress, and removes staging", async () => {
    const fixture = await mountedSeedFixture();
    const moduleAdmin = join(fixture.semesterRoot, "MH2100", "00 Module Admin");
    await mkdir(moduleAdmin, { recursive: true });
    await writeFile(
      join(moduleAdmin, "00 Module Profile.md"),
      fixture.plan.operations.find(
        ({ path }) => path === "00 Module Admin/00 Module Profile.md",
      )?.contents ?? "",
    );
    let injected = false;
    const report = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      {
        checkpoint: async ({ checkpoint }) => {
          if (!injected && checkpoint === "during-publication") {
            injected = true;
            await writeFile(
              join(moduleAdmin, "50 Textbook Register.json"),
              "conflict\n",
            );
          }
        },
      },
    );

    assert.equal(report.outcome, "blocked");
    assert.match(report.evidence.join("\n"), /conflict/u);
    assert.match(report.evidence.join("\n"), /operations remaining/u);
    assert.equal(
      (await readdir(fixture.stateRoot)).some((name) =>
        name.startsWith(".academic-os-stage-"),
      ),
      false,
    );
    const journal = await readOnlySeedJournal(fixture.stateRoot);
    assert.equal(journal.at(-1)?.outcome, "blocked");
    assert.equal(
      journal.some(({ type }) => type === "failure"),
      true,
    );

    await rm(join(moduleAdmin, "50 Textbook Register.json"));
    const inspected = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
    );
    assert.equal(inspected.outcome, "safely-resumable");
    assert.match(inspected.evidence.join("\n"), /prior blocked outcome/u);
    const journalPath = await onlyJournalPath(fixture.stateRoot);
    const completeBytes = await readFile(journalPath, "utf8");
    const records = completeBytes.trimEnd().split("\n");
    const outcome = records.pop();
    assert.match(outcome ?? "", /"outcome":"blocked"/u);
    const interruptedBytes = `${records.join("\n")}\n`;
    await writeFile(journalPath, interruptedBytes);

    const preview = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "preview",
    );
    assert.equal(preview.outcome, "preview");
    const pending = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
    );
    assert.equal(pending.outcome, "safely-resumable");
    assert.match(pending.evidence.join("\n"), /interrupted failure.*conflict/u);

    const changedPlan = structuredClone(fixture.plan);
    const profile = changedPlan.operations.find(({ path }) =>
      path.endsWith("Module Profile.md"),
    );
    assert.ok(profile);
    profile.contents += "\nDifferent approved input.";
    const changed = await seedMountedModule(
      fixture.config,
      changedPlan,
      "apply",
      {
        resume: true,
      },
    );
    assert.equal(changed.outcome, "blocked");
    assert.match(changed.evidence.join("\n"), /approved plan changed/u);
    assert.equal(await readFile(journalPath, "utf8"), interruptedBytes);

    const resumed = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      { resume: true },
    );
    assert.equal(resumed.outcome, "completed");
    const resumedBytes = await readFile(journalPath, "utf8");
    assert.ok(resumedBytes.startsWith(interruptedBytes));
    const resumedJournal = await readOnlySeedJournal(fixture.stateRoot);
    assert.equal(resumedJournal[records.length]?.outcome, "blocked");
    assert.equal(resumedJournal.at(-1)?.outcome, "completed");

    const repeated = await seedMountedModule(
      fixture.config,
      fixture.plan,
      "apply",
      {
        resume: true,
      },
    );
    assert.equal(repeated.outcome, "completed");
    assert.equal(await readFile(journalPath, "utf8"), resumedBytes);
  });
});

async function mountedSeedFixture() {
  const root = await mkdtemp(join(tmpdir(), "academic-os-resume-seed-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const semesterRoot = join(driveMount, "Modules", "Y2S1");
  await mkdir(semesterRoot, { recursive: true });
  await mkdir(stateRoot);
  const controls = validModuleControls();
  const plan = createModuleSeedPlan({
    module: "MH2100",
    semester: "Y2S1",
    profile: controls.profile ?? "",
    definition: flatModuleDefinition,
    contract: testModuleContract,
  });
  return {
    config: {
      driveMount,
      stateRoot,
      semester: "Y2S1",
      module: "MH2100",
      semesterRoots: { Y2S1: "Modules/Y2S1" },
    },
    plan,
    semesterRoot,
    stateRoot,
  };
}

async function interruptedPublicationFixture(afterClaim = true) {
  const fixture = await mountedSeedFixture();
  let interrupted = false;
  await assert.rejects(
    seedMountedModule(fixture.config, fixture.plan, "apply", {
      checkpoint: async ({ checkpoint, operation }) => {
        if (
          !interrupted &&
          checkpoint === "during-publication" &&
          (!afterClaim || operation !== undefined)
        ) {
          interrupted = true;
          throw new Error("synthetic publication interruption");
        }
      },
    }),
    /synthetic publication interruption/u,
  );
  return fixture;
}

async function onlyJournalPath(stateRoot: string): Promise<string> {
  const directory = join(stateRoot, "journals", "seeds");
  const entries = await readdir(directory);
  assert.equal(entries.length, 1);
  return join(directory, entries[0] ?? "missing");
}

interface JournalEvent {
  type: string;
  plan?: unknown;
  target: { module: string };
  stagingRoot?: string;
  preconditions?: { contractVersion: number | "unavailable" };
  outcome?: string;
}

async function readOnlySeedJournal(stateRoot: string): Promise<JournalEvent[]> {
  return (await readFile(await onlyJournalPath(stateRoot), "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as JournalEvent);
}
