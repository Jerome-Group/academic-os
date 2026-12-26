import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { afterEach, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import {
  renderResearchProjectTemplate,
  researchProjectControlPaths,
} from "../../src/conformance/research-project-control-paths.js";
import { loadResearchProjectContract } from "../../src/contract/load-research-project-contract.js";
import {
  interpolateModuleCode,
  pinnedDocumentNames,
  pinnedDocumentPaths,
} from "../../src/contract/pinned-documents.js";
import { researchProjectSharedControlPaths } from "../../src/contract/research-project-structure.js";
import { mountedPublicationPaths } from "../../src/mounted/replace-mounted-file.js";
import { testModuleContract } from "../fixtures/module-contract.js";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const temporaryRoots: string[] = [];
const teachingProcedure = pinnedDocumentPaths.teachingProcedure;

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true })),
  );
});

async function cohortFixture(
  modules = ["CC0006", "MH2100"],
  options: {
    duplicateModules?: string[];
    researchStatus?: "active" | "inactive";
    stateBase?: string | undefined;
  } = {},
): Promise<{
  root: string;
  configPath: string;
  stateRoot: string;
  moduleRoots: Map<string, string>;
  researchRoot: string;
}> {
  const root = await mkdtemp(join(tmpdir(), "academic-os-pinned-cli-"));
  temporaryRoots.push(root);
  const driveMount = join(root, "Drive");
  const stateRoot =
    options.stateBase === undefined
      ? join(root, "state")
      : await mkdtemp(join(options.stateBase, "pinned-cli-state-"));
  if (options.stateBase === undefined) await mkdir(stateRoot);
  else temporaryRoots.push(stateRoot);
  const moduleRoots = new Map<string, string>();
  for (const module of modules) {
    const moduleRoot = join(driveMount, "Modules", "Y2S1", module);
    moduleRoots.set(module, moduleRoot);
    for (const name of pinnedDocumentNames) {
      const path = join(moduleRoot, pinnedDocumentPaths[name]);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(
        path,
        interpolateModuleCode(testModuleContract.pinnedDocuments[name], module),
        "utf8",
      );
    }
  }
  const researchRoot = join(driveMount, "Research", "Example Project");
  const researchContract = await loadResearchProjectContract();
  for (const path of [
    ...researchProjectSharedControlPaths,
    researchProjectControlPaths.definition,
  ]) {
    const target = join(researchRoot, path);
    const template: string | undefined = researchContract.seedFiles[path];
    assert.ok(template, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(
      target,
      renderResearchProjectTemplate(template, "Example Project"),
      "utf8",
    );
  }
  const configPath = join(root, "academic-os.config.json");
  await writeFile(
    configPath,
    JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y2S1",
      semesters: {
        Y2S1: {
          root: "Modules/Y2S1",
          status: "active",
          modules,
        },
        ...(options.duplicateModules === undefined
          ? {}
          : {
              Y1S2: {
                root: "Modules/Y1S2",
                status: "past",
                modules: options.duplicateModules,
              },
            }),
      },
      research: {
        root: "Research",
        projects: {
          "example-project": {
            folder: "Example Project",
            status: options.researchStatus ?? "active",
          },
        },
      },
    }),
    "utf8",
  );
  return { root, configPath, stateRoot, moduleRoots, researchRoot };
}

async function treeSnapshot(root: string) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return await Promise.all(
    entries
      .map((entry) => ({
        path: relative(root, join(entry.parentPath, entry.name)),
        directory: entry.isDirectory(),
      }))
      .sort((left, right) => left.path.localeCompare(right.path))
      .map(async (entry) => ({
        ...entry,
        ...(entry.directory
          ? {}
          : {
              bytes: (await readFile(join(root, entry.path))).toString(
                "base64",
              ),
            }),
      })),
  );
}

describe("academic-os pinned refresh", () => {
  it("refreshes and verifies only AGENTS.md in a selected historical semester", async () => {
    const fixture = await cohortFixture(["MH2100"]);
    const config = JSON.parse(await readFile(fixture.configPath, "utf8"));
    config.semesters.Y1S2 = {
      root: "Modules/Y1S2",
      status: "past",
      modules: ["AB1234"],
    };
    await writeFile(fixture.configPath, JSON.stringify(config));
    const historical = join(config.driveMount, "Modules/Y1S2/AB1234");
    await mkdir(join(historical, "docs"), { recursive: true });
    const oldAgents =
      "# Historical instructions\r\nEvidence from the old version.\r\n";
    const agents = join(historical, "AGENTS.md");
    const nearby = join(historical, teachingProcedure);
    await writeFile(agents, oldAgents);
    await writeFile(nearby, "# Nearby pinned copy\n");
    await writeFile(join(historical, "local-notes.md"), "# Local notes\n");
    const previous = await treeSnapshot(config.driveMount);
    const args = [
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--semester",
      "Y1S2",
      "--document",
      "AGENTS.md",
      "--json",
    ];
    const preview = await runCli(...args);
    assert.equal(preview.exitCode, 1, preview.stdout);
    const plan = JSON.parse(preview.stdout);
    assert.deepEqual(
      plan.rewrites.map(
        ({ path, semester }: { path: string; semester: string }) => ({
          path,
          semester,
        }),
      ),
      [{ path: "AGENTS.md", semester: "Y1S2" }],
    );
    assert.deepEqual(await treeSnapshot(config.driveMount), previous);

    const apply = await runCli(...args, "--apply");
    assert.equal(apply.exitCode, 0, apply.stdout);
    const result = JSON.parse(apply.stdout);
    assert.equal(result.rewritten, 1);
    const current = await readFile(agents, "utf8");
    assert.equal(
      current,
      interpolateModuleCode(
        testModuleContract.pinnedDocuments.agents,
        "AB1234",
      ),
    );
    const retained = (await readFile(result.journal, "utf8"))
      .trimEnd()
      .split("\n")
      .map((row) => JSON.parse(row))
      .find(({ type }) => type === "backup");
    assert.equal(await readFile(retained.backup, "utf8"), oldAgents);
    const changed = "Modules/Y1S2/AB1234/AGENTS.md";
    assert.deepEqual(
      (await treeSnapshot(config.driveMount)).filter(
        ({ path }) => path !== changed,
      ),
      previous.filter(({ path }) => path !== changed),
    );
    const repeat = await runCli(...args, "--apply");
    assert.equal(repeat.exitCode, 0, repeat.stdout);
    assert.equal(JSON.parse(repeat.stdout).rewritten, 0);
  });

  it("holds an interrupted exclusive publication even when the destination was created", async () => {
    const fixture = await cohortFixture(["MH2100"]);
    const target = join(fixture.moduleRoots.get("MH2100") ?? "", "AGENTS.md");
    const expected = await readFile(target);
    await rm(target);
    const tools = join(fixture.root, "tools");
    await mkdir(tools);
    const compiler = execFileSync("which", ["cc"], { encoding: "utf8" }).trim();
    const compilerThatDropsRenameReceipt = `#!/bin/sh
set -eu
"$PINNED_TEST_COMPILER" "$@"
for output do :; done
mv "$output" "$output.real"
cat > "$output" <<'SH'
#!/bin/sh
"$0.real" "$@" > /dev/null || exit $?
kill -KILL $$
SH
`;
    await writeFile(join(tools, "cc"), compilerThatDropsRenameReceipt, {
      mode: 0o700,
    });
    const args = [
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--json",
    ];
    const applied = await runCliWithEnvironment(
      { PATH: `${tools}:${process.env.PATH}`, PINNED_TEST_COMPILER: compiler },
      ...args,
      "--document",
      "AGENTS.md",
      "--apply",
    );
    assert.equal(applied.exitCode, 2, JSON.stringify(applied));
    const report = JSON.parse(applied.stdout);
    assert.equal(report.outcome, "partially-rewritten");
    assert.equal(report.rewritten, 0);
    assert.match(
      report.refusals.join(" "),
      /destination matches the intended bytes/u,
    );
    assert.deepEqual(await readFile(target), expected);
    const events = (await readFile(report.journal, "utf8"))
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row));
    assert.deepEqual(
      events.map(({ type }) => type),
      ["intent", "unconfirmed"],
    );
    await assert.rejects(readFile(events[0].capture), { code: "ENOENT" });
    assert.equal(
      await readFile(events[0].recoveryMarker, "utf8"),
      `${basename(events[0].capture)}\n`,
    );

    const beforeRetry = await treeSnapshot(fixture.root);
    for (const scope of [[], ["--document", "AGENTS.md"]]) {
      const retry = await runCli(...args, ...scope, "--apply");
      assert.equal(retry.exitCode, 2, JSON.stringify(retry));
      assert.match(retry.stdout, /pinned refresh is active or interrupted/u);
    }
    assert.deepEqual(await treeSnapshot(fixture.root), beforeRetry);
    await rm(events[0].recoveryMarker);
    const recovered = await runCli(...args, "--apply");
    assert.equal(recovered.exitCode, 0, JSON.stringify(recovered));
    assert.equal(JSON.parse(recovered.stdout).rewritten, 0);
    assert.equal(JSON.parse(recovered.stdout).journal, undefined);
  });

  it("reports a verified rewrite when the final marker removal sync fails", async () => {
    const stateBase = process.env.PINNED_RECOVERY_TEST_STATE_BASE;
    const fixture = await cohortFixture(["MH2100"], { stateBase });
    const target = join(fixture.moduleRoots.get("MH2100") ?? "", "AGENTS.md");
    const expected = await readFile(target);
    await writeFile(target, "earlier bytes");
    if (stateBase !== undefined) {
      const refused = await runCli(
        "pinned",
        "refresh",
        "--config",
        fixture.configPath,
        "--apply",
        "--json",
      );
      assert.equal(refused.exitCode, 2, JSON.stringify(refused));
      assert.match(refused.stdout, /same filesystem.*--recovery-root/u);
      assert.equal(await readFile(target, "utf8"), "earlier bytes");
    }
    const recoveryRoot = join(fixture.root, "private originals");
    await mkdir(recoveryRoot, { mode: 0o700 });
    const { marker } = mountedPublicationPaths(target);
    const inject = join(fixture.root, "fail-marker-removal-sync.cjs");
    await writeFile(
      inject,
      `
const { existsSync } = require("node:fs");
const { syncBuiltinESMExports } = require("node:module");
const fs = require("node:fs/promises");
const open = fs.open;
fs.open = async (path, ...rest) => {
  const handle = await open(path, ...rest);
  if (path === ${JSON.stringify(dirname(target))}) {
    const sync = handle.sync.bind(handle);
    handle.sync = async () => {
      if (!existsSync(${JSON.stringify(marker)})) throw new Error("injected final sync failure");
      return sync();
    };
  }
  return handle;
};
syncBuiltinESMExports();
`,
    );
    const args = [
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--document",
      "AGENTS.md",
      "--apply",
      "--recovery-root",
      recoveryRoot,
      "--json",
    ];
    const applied = await runCliWithEnvironment(
      { NODE_OPTIONS: `--import=${pathToFileURL(inject)}` },
      ...args,
    );
    assert.equal(applied.exitCode, 2, JSON.stringify(applied));
    const report = JSON.parse(applied.stdout);
    assert.equal(report.outcome, "partially-rewritten");
    assert.equal(report.rewritten, 1);
    assert.match(
      report.refusals.join(" "),
      /Publication verified and recovery marker removed.*injected final sync failure/u,
    );
    const events = (await readFile(report.journal, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      events.map(({ type }) => type),
      ["backup", "intent", "result"],
    );
    assert.match(events[2].cleanupWarning, /injected final sync failure/u);
    const { capture, recoveryMarker, retained } = events[1];
    assert.equal(dirname(dirname(retained)), recoveryRoot);
    assert.equal(await readFile(retained, "utf8"), "earlier bytes");
    assert.deepEqual(await readFile(target), expected);
    await assert.rejects(readFile(capture), { code: "ENOENT" });
    await assert.rejects(readFile(recoveryMarker), { code: "ENOENT" });

    const retry = await runCli(...args);
    assert.equal(retry.exitCode, 0, JSON.stringify(retry));
    assert.equal(JSON.parse(retry.stdout).rewritten, 0);
    assert.equal(JSON.parse(retry.stdout).journal, undefined);
  });

  it("reports each applicable hold before reading damaged controls", async () => {
    const fixture = await cohortFixture(["MH2100"]);
    const module = fixture.moduleRoots.get("MH2100") ?? "";
    for (const root of [module, fixture.researchRoot]) {
      const path = join(root, "AGENTS.md");
      const { marker } = mountedPublicationPaths(path);
      await writeFile(marker, "");
      await writeFile(path, Buffer.from([0xff]));
    }
    const args = [
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--apply",
      "--json",
    ];
    for (const scope of [
      [],
      ["--document", "AGENTS.md"],
      ["--research-project", "example-project"],
    ]) {
      const result = await runCli(...args, ...scope);
      assert.equal(result.exitCode, 2, JSON.stringify(result));
      assert.match(
        result.stdout + result.stderr,
        /pinned refresh is active or interrupted/u,
      );
    }
  });

  it("reports a current cohort and exits zero", async () => {
    const fixture = await cohortFixture();

    const result = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--json",
    );

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.command, "pinned refresh");
    assert.equal(report.outcome, "current");
    assert.deepEqual(report.counts, { current: 14, stale: 0, missing: 0 });
    assert.deepEqual(await readdir(fixture.stateRoot), []);
  });

  it("retains the human success message for a completely current cohort", async () => {
    const fixture = await cohortFixture();
    const result = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
    );

    assert.equal(result.exitCode, 0, JSON.stringify(result));
    assert.match(result.stdout, /Every pinned copy is current\.\n$/u);
  });

  it("reports an incomplete refresh when its only module is unresolved", async () => {
    const fixture = await cohortFixture(["MH2100"]);
    const moduleRoot = fixture.moduleRoots.get("MH2100");
    assert.ok(moduleRoot);
    await rm(moduleRoot, { recursive: true });
    const arguments_ = ["pinned", "refresh", "--config", fixture.configPath];
    const json = await runCli(...arguments_, "--json");

    assert.equal(json.exitCode, 2, JSON.stringify(json));
    const report = JSON.parse(json.stdout);
    assert.equal(report.outcome, "incomplete");
    assert.equal(report.unresolved.length, 1);
    assert.equal(report.unresolved[0].module, "MH2100");
    assert.deepEqual(report.counts, { current: 0, stale: 0, missing: 0 });
    assert.deepEqual(report.rewrites, []);

    const human = await runCli(...arguments_);
    assert.equal(human.exitCode, 2, JSON.stringify(human));
    assert.match(human.stdout, /Unresolved Y2S1\/MH2100:/u);
    assert.doesNotMatch(human.stdout, /Every pinned copy is current\./u);
    assert.match(human.stdout, /Refresh incomplete\./u);
    assert.deepEqual(await readdir(fixture.stateRoot), []);
  });

  for (const modules of [["MH2100"], ["CC0006", "MH2100"]]) {
    for (const apply of [false, true]) {
      it(`preserves duplicate selection for a ${modules.length === 1 ? "duplicate-only" : "mixed"} cohort in ${apply ? "apply" : "preview"}`, async () => {
        const fixture = await cohortFixture(modules, {
          duplicateModules: ["MH2100"],
        });
        const uniqueRoot = fixture.moduleRoots.get("CC0006");
        if (uniqueRoot !== undefined) {
          await writeFile(
            join(uniqueRoot, teachingProcedure),
            "# Stale unique copy\n",
          );
        }
        const before = await treeSnapshot(fixture.root);
        const arguments_ = [
          "pinned",
          "refresh",
          "--config",
          fixture.configPath,
          ...(apply ? ["--apply"] : []),
        ];

        const json = await runCli(...arguments_, "--json");
        assert.equal(json.exitCode, 2, JSON.stringify(json));
        const report = JSON.parse(json.stdout);
        assert.equal(report.outcome, apply ? "refused" : "incomplete");
        assert.deepEqual(report.unresolved, [
          { semester: "Y1S2", module: "MH2100", reason: "duplicated-module" },
          { semester: "Y2S1", module: "MH2100", reason: "duplicated-module" },
        ]);
        assert.deepEqual(
          report.counts,
          uniqueRoot === undefined
            ? { current: 0, stale: 0, missing: 0 }
            : { current: 6, stale: 1, missing: 0 },
        );
        assert.equal(report.rewrites.length, uniqueRoot === undefined ? 0 : 1);
        assert.equal(report.rewritten, 0);
        assert.equal(report.journal, undefined);

        const human = await runCli(...arguments_);
        assert.equal(human.exitCode, 2, JSON.stringify(human));
        assert.match(
          human.stdout,
          /Unresolved Y2S1\/MH2100: duplicated-module/u,
        );
        assert.doesNotMatch(human.stdout, /Every pinned copy is current\./u);
        assert.match(human.stdout, /Refresh incomplete\./u);
        assert.deepEqual(await treeSnapshot(fixture.root), before);
      });
    }
  }

  for (const stale of [false, true]) {
    it(`keeps inactive Research ${stale ? "stale" : "current"} controls read-only`, async () => {
      const fixture = await cohortFixture(undefined, {
        researchStatus: "inactive",
      });
      const target = join(fixture.researchRoot, "AGENTS.md");
      if (stale) await writeFile(target, "# Stale inactive router\n");
      const before = await treeSnapshot(fixture.root);
      const arguments_ = [
        "pinned",
        "refresh",
        "--config",
        fixture.configPath,
        "--research-project",
        "example-project",
        "--json",
      ];

      const preview = await runCli(...arguments_);
      assert.equal(preview.exitCode, stale ? 1 : 0, JSON.stringify(preview));
      const report = JSON.parse(preview.stdout);
      assert.equal(report.outcome, stale ? "stale" : "current");
      assert.equal(report.rewrites.length, stale ? 1 : 0);
      assert.equal(report.rewritten, 0);
      assert.equal(report.journal, undefined);
      assert.deepEqual(await treeSnapshot(fixture.root), before);

      const applied = await runCli(...arguments_, "--apply");
      assert.equal(applied.exitCode, 2, JSON.stringify(applied));
      assert.match(applied.stderr + applied.stdout, /inactive and read-only/u);
      assert.deepEqual(await treeSnapshot(fixture.root), before);
    });
  }

  it("closes refused refreshes with an incomplete message", async () => {
    const fixture = await cohortFixture();
    const moduleRoot = fixture.moduleRoots.get("MH2100");
    assert.ok(moduleRoot);
    await rm(join(moduleRoot, "docs"), { recursive: true });
    const result = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--apply",
    );

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    assert.match(result.stdout, /Pinned document refresh: refused \(apply\)/u);
    assert.match(result.stdout, /Refused MH2100/u);
    assert.doesNotMatch(result.stdout, /Every pinned copy is current\./u);
    assert.match(result.stdout, /Refresh incomplete\./u);
    assert.deepEqual(await readdir(fixture.stateRoot), []);
  });

  it("previews a stale copy without writing, then rewrites it on apply", async () => {
    const fixture = await cohortFixture();
    const target = join(
      fixture.moduleRoots.get("MH2100") ?? "",
      teachingProcedure,
    );
    await writeFile(target, "# Edited in the module\n", "utf8");

    const preview = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--json",
    );

    assert.equal(preview.exitCode, 1, JSON.stringify(preview));
    const previewed = JSON.parse(preview.stdout);
    assert.equal(previewed.outcome, "stale");
    assert.equal(previewed.mode, "preview");
    assert.equal(previewed.rewrites.length, 1);
    assert.equal(previewed.rewrites[0].module, "MH2100");
    assert.match(previewed.rewrites[0].evidence, /at line 1, which reads/u);
    assert.equal(previewed.rewrites[0].expected, undefined);
    assert.equal(await readFile(target, "utf8"), "# Edited in the module\n");

    const applied = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--apply",
      "--json",
    );

    assert.equal(applied.exitCode, 0, JSON.stringify(applied));
    const report = JSON.parse(applied.stdout);
    assert.equal(report.outcome, "current");
    assert.equal(report.rewritten, 1);
    assert.equal(
      await readFile(target, "utf8"),
      interpolateModuleCode(
        testModuleContract.pinnedDocuments.teachingProcedure,
        "MH2100",
      ),
    );
    assert.match(String(report.journal), /journals\/pinned-documents\//u);
    const events = (await readFile(report.journal, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const backup = events.find(({ type }) => type === "intent")?.backup;
    assert.equal(await readFile(backup, "utf8"), "# Edited in the module\n");
  });

  it("refreshes only one Research project's shared controls with an original backup", async () => {
    const fixture = await cohortFixture();
    const target = join(fixture.researchRoot, "AGENTS.md");
    const expected = await readFile(target, "utf8");
    await writeFile(target, "# Local stale router\n", "utf8");

    const preview = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--json",
    );
    assert.equal(preview.exitCode, 1, preview.stderr);
    assert.equal(JSON.parse(preview.stdout).rewrites.length, 1);
    assert.equal(await readFile(target, "utf8"), "# Local stale router\n");

    const applied = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--research-project",
      "example-project",
      "--apply",
      "--json",
    );
    assert.equal(applied.exitCode, 0, applied.stderr);
    const report = JSON.parse(applied.stdout);
    assert.deepEqual(report.target, {
      kind: "research-project",
      key: "example-project",
    });
    assert.equal(report.rewritten, 1);
    const events = (await readFile(report.journal, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const backup = events.find(({ type }) => type === "intent")?.backup;
    assert.equal(await readFile(backup, "utf8"), "# Local stale router\n");
    assert.equal(await readFile(target, "utf8"), expected);
  });

  it("names the stale copy in human output and stops without --apply", async () => {
    const fixture = await cohortFixture();
    await writeFile(
      join(fixture.moduleRoots.get("CC0006") ?? "", teachingProcedure),
      "# Edited in the module\n",
      "utf8",
    );

    const result = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
    );

    assert.equal(result.exitCode, 1, JSON.stringify(result));
    assert.match(result.stdout, /Pinned document refresh: stale \(preview\)/u);
    assert.match(
      result.stdout,
      /Rewrite CC0006 docs\/20 Teaching Procedure\.md/u,
    );
    assert.match(result.stdout, /Preview only\. Re-run with --apply\./u);
  });

  it("reports a module it cannot read without hiding what the others owe", async () => {
    const fixture = await cohortFixture();
    await rm(fixture.moduleRoots.get("MH2100") ?? "", { recursive: true });
    await writeFile(
      join(fixture.moduleRoots.get("CC0006") ?? "", teachingProcedure),
      "# Edited in the module\n",
      "utf8",
    );

    const result = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--json",
    );

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    const report = JSON.parse(result.stdout);
    assert.equal(report.unresolved.length, 1);
    assert.equal(report.unresolved[0].module, "MH2100");
    assert.equal(report.rewrites.length, 1);
    assert.equal(report.rewrites[0].module, "CC0006");
    assert.deepEqual(report.counts, { current: 6, stale: 1, missing: 0 });
  });

  it("rejects an unknown flag rather than guessing", async () => {
    const fixture = await cohortFixture();

    const result = await runCli(
      "pinned",
      "refresh",
      "--config",
      fixture.configPath,
      "--force",
    );

    assert.equal(result.exitCode, 2, JSON.stringify(result));
    assert.match(
      result.stderr + result.stdout,
      /Unexpected argument: --force/u,
    );
  });
});
