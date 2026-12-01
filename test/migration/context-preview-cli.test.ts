import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";
import { runCli, runCliWithEnvironment } from "../support/run-cli.js";

const moduleCode = "AB1234";
const title = "Synthetic Module";
const template = `# ${moduleCode} — ${title}\n\nPurpose: organise learning and work for ${moduleCode}.\n\n## Language\n`;
const definition = `schema_version: 2\ncontract_version: 9\nmodule:\n  code: ${moduleCode}\n  title: ${title}\noffering:\n  academic_year: 2025-2026\n  semester: 1\n  status: past\n`;
const hash = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");

async function fixture(t: TestContext, source: string | Uint8Array = template) {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), "context-preview-")),
  );
  t.after(() => rm(root, { recursive: true, force: true }));
  const driveMount = join(root, "Drive");
  const stateRoot = join(root, "State");
  const moduleRoot = join(driveMount, "Semester", moduleCode);
  const admin = join(moduleRoot, "00 Module Admin");
  const config = join(root, "config.json");
  const context = join(moduleRoot, "CONTEXT.md");
  const selector = join(admin, "01 Module Records.json");
  await mkdir(admin, { recursive: true });
  await mkdir(stateRoot, { mode: 0o700 });
  await writeFile(context, source);
  await writeFile(join(admin, "10 Module Definition.yaml"), definition);
  await writeFile(
    config,
    JSON.stringify({
      driveMount,
      stateRoot,
      activeSemester: "Y1S1",
      semesters: {
        Y1S1: { root: "Semester", status: "active", modules: [moduleCode] },
      },
    }),
  );
  const target = [
    "--config",
    config,
    "--semester",
    "Y1S1",
    "--module",
    moduleCode,
    "--json",
  ];
  const preview = ["migration", "preview-context", ...target];
  const select = async () => {
    const staged = await runCli("migration", "stage-records", ...target);
    assert.equal(staged.exitCode, 0, staged.stdout);
    const applied = await runCli(
      "migration",
      "apply-records",
      ...target,
      "--plan-sha256",
      JSON.parse(staged.stdout).planSha256,
    );
    assert.equal(applied.exitCode, 0, applied.stdout);
  };
  return {
    admin,
    context,
    moduleRoot,
    preview,
    root,
    select,
    selector,
    stateRoot,
  };
}

test("configured Context preview covers exact CRLF and multibyte bytes under legacy and selected authority", async (t) => {
  const prefix = template.replaceAll("\n", "\r\n");
  const chunks = [
    prefix,
    "\r\n",
    "- **Résumé** — Placement cue \u{1F4D6}\r\n",
    "\r\n",
    "**Local label**:\r\nA literal definition.\r\nIts second line.\r\n",
    "\r\n",
    "A local convention needs owner interpretation.",
  ];
  const source = chunks.join("");
  const f = await fixture(t, source);
  const initialRoot = await readdir(f.moduleRoot);
  const legacy = await runCli(...f.preview);
  assert.equal(legacy.exitCode, 0, legacy.stdout);
  const plan = JSON.parse(legacy.stdout);
  assert.equal(plan.outcome, "needs-review");
  assert.deepEqual(plan.target, {
    module: moduleCode,
    semester: "Y1S1",
    academicYear: "2025-2026",
    contractVersion: 9,
  });
  assert.deepEqual(plan.authority, {
    kind: "legacy",
    definitionSha256: hash(definition),
  });
  assert.deepEqual(plan.source, {
    path: "CONTEXT.md",
    byteLength: Buffer.byteLength(source),
    sha256: hash(source),
  });
  assert.deepEqual(
    plan.spans.map((span: { kind: string }) => span.kind),
    [
      "seed-scaffold",
      "whitespace",
      "term-candidate",
      "whitespace",
      "term-candidate",
      "whitespace",
      "unresolved",
    ],
  );
  assert.equal(plan.spans[2].term, "Résumé");
  assert.equal(plan.spans[2].meaning, "Placement cue \u{1F4D6}");
  assert.equal(plan.spans[4].term, "Local label");
  assert.equal(
    plan.spans[4].meaning,
    "A literal definition.\nIts second line.",
  );
  let cursor = 0;
  const bytes = Buffer.from(source);
  for (const [index, chunk] of chunks.entries()) {
    const end = cursor + Buffer.byteLength(chunk);
    assert.equal(plan.spans[index].startByte, cursor);
    assert.equal(plan.spans[index].endByte, end);
    assert.deepEqual(bytes.subarray(cursor, end), Buffer.from(chunk));
    cursor = end;
  }
  assert.equal(plan.spans[6].reason, "prose");
  assert.deepEqual(await readdir(f.stateRoot), []);
  assert.deepEqual(await readdir(f.moduleRoot), initialRoot);
  assert.equal(await readFile(f.context, "utf8"), source);

  await f.select();
  const selectedBytes = await readFile(f.selector);
  const stateBefore = await readdir(f.stateRoot, { recursive: true });
  const moduleBefore = await readdir(f.moduleRoot, { recursive: true });
  const selected = await runCli(...f.preview);
  assert.equal(selected.exitCode, 0, selected.stdout);
  const selectedPlan = JSON.parse(selected.stdout);
  assert.deepEqual(selectedPlan.authority, {
    kind: "selected",
    selectorSha256: hash(selectedBytes),
    definitionSha256: JSON.parse(selectedBytes.toString()).records.definition,
  });
  assert.notEqual(selectedPlan.planSha256, plan.planSha256);
  assert.deepEqual(selectedPlan.spans, plan.spans);
  assert.deepEqual(selectedPlan.source, plan.source);
  assert.equal((await runCli(...f.preview)).stdout, selected.stdout);
  assert.deepEqual(
    await readdir(f.stateRoot, { recursive: true }),
    stateBefore,
  );
  assert.deepEqual(
    await readdir(f.moduleRoot, { recursive: true }),
    moduleBefore,
  );
  assert.deepEqual(await readFile(f.selector), selectedBytes);
  assert.equal(await readFile(f.context, "utf8"), source);
});

test("configured Context preview resolves the seed and parks duplicate and unsupported text", async (t) => {
  const f = await fixture(t);
  const seeded = await runCli(...f.preview);
  assert.equal(seeded.exitCode, 0, seeded.stdout);
  assert.equal(JSON.parse(seeded.stdout).outcome, "previewed");
  await writeFile(
    f.context,
    `${template}\n**Café**: First meaning.\n**Cafe\u0301**: Second meaning.\n`,
  );
  const duplicate = JSON.parse((await runCli(...f.preview)).stdout);
  assert.equal(duplicate.outcome, "needs-review");
  assert.deepEqual(
    duplicate.spans.slice(2).map((span: { reason: string }) => span.reason),
    ["duplicate-term", "duplicate-term"],
  );
  await writeFile(
    f.context,
    `${template}\n~~~md\n**Fake term**: Example only.\n~~~\n`,
  );
  const fenced = JSON.parse((await runCli(...f.preview)).stdout);
  assert.equal(fenced.outcome, "needs-review");
  assert.equal(fenced.spans[0].reason, "layout");
  assert.equal(fenced.spans[0].endByte, fenced.source.byteLength);
});

test("configured Context preview keeps unsupported Markdown blocks unresolved", async (t) => {
  const f = await fixture(t);
  const label = "**Local label**:";
  const cases = {
    "tab-separated ordered list": `${label}\r\n1.\tFirst item.\r\n2.\tSecond item.`,
    "empty ordered item": `${label}\n1.\n`,
    "Setext heading": `${label}\nOther heading\n===\n`,
    "inline term in a Setext heading": `${label} Not a glossary entry.\n===\n`,
    "link reference definition": `${label}\n[link]: https://example.test/context\n`,
    "lazy blockquote continuation": `> Quoted example\n${label} Not a glossary entry.\n`,
    "HTML block across blank lines": `<div>\n\n${label} Not a glossary entry.\n\n</div>\n`,
    table: `${label}\nName | Example\n--- | ---\n`,
  };
  for (const [name, body] of Object.entries(cases)) {
    await t.test(name, async () => {
      const source = `${template}\n${body}`;
      await writeFile(f.context, source);
      const preview = await runCli(...f.preview);
      assert.equal(preview.exitCode, 0, preview.stdout);
      const plan = JSON.parse(preview.stdout);
      assert.equal(plan.outcome, "needs-review", preview.stdout);
      let cursor = 0;
      for (const span of plan.spans) {
        assert.notEqual(span.kind, "term-candidate", preview.stdout);
        assert.equal(span.startByte, cursor);
        assert.ok(span.endByte > span.startByte);
        cursor = span.endByte;
      }
      assert.equal(cursor, Buffer.byteLength(source));
      assert.equal(plan.source.sha256, hash(source));
      assert.equal(await readFile(f.context, "utf8"), source);
    });
  }
});

test("configured Context preview compares a legacy Definition with the offering and bounds the source", async (t) => {
  const f = await fixture(t);
  const definitionPath = join(f.admin, "10 Module Definition.yaml");
  await writeFile(
    definitionPath,
    definition.replace("contract_version: 9", "contract_version: 8"),
  );
  const old = await runCli(...f.preview);
  assert.equal(old.exitCode, 0, old.stdout);
  assert.equal(JSON.parse(old.stdout).target.contractVersion, 8);
  await writeFile(
    definitionPath,
    definition.replace("semester: 1", "semester: 2"),
  );
  const mismatch = await runCli(...f.preview);
  assert.equal(mismatch.exitCode, 2, mismatch.stdout);
  assert.equal(JSON.parse(mismatch.stdout).code, "definition-mismatch");
  await writeFile(definitionPath, definition);
  await writeFile(f.context, "x".repeat(256 * 1024 + 1));
  const tooLarge = await runCli(...f.preview);
  assert.equal(tooLarge.exitCode, 2, tooLarge.stdout);
  assert.equal(JSON.parse(tooLarge.stdout).code, "context-too-large");
});

test("configured Context preview refuses absent, unsafe, malformed or competing inputs", async (t) => {
  const f = await fixture(t, Uint8Array.of(0xff));
  const malformed = await runCli(...f.preview);
  assert.equal(malformed.exitCode, 2, malformed.stdout);
  assert.equal(JSON.parse(malformed.stdout).code, "invalid-context-utf8");
  await rm(f.context);
  const missing = await runCli(...f.preview);
  assert.equal(missing.exitCode, 2, missing.stdout);
  assert.equal(JSON.parse(missing.stdout).code, "missing-context");
  const outside = join(f.root, "other.md");
  await writeFile(outside, template);
  await symlink(outside, f.context);
  const unsafe = await runCli(...f.preview);
  assert.equal(unsafe.exitCode, 2, unsafe.stdout);
  assert.equal(JSON.parse(unsafe.stdout).error.code, "invalid-target");
  await rm(f.context);
  await writeFile(f.context, template);
  await f.select();
  await writeFile(join(f.admin, "00 Module.json"), "{}\n");
  const competing = await runCli(...f.preview);
  assert.equal(competing.exitCode, 2, competing.stdout);
  assert.match(
    JSON.parse(competing.stdout).error.message,
    /Two incompatible Module control selectors/u,
  );
});

for (const changed of ["source", "selector"] as const) {
  test(`configured Context preview refuses ${changed} drift after first observation`, async (t) => {
    const f = await fixture(t);
    await f.select();
    const destination = changed === "source" ? f.context : f.selector;
    const hook = join(f.root, "change-context-input.mjs");
    await writeFile(
      hook,
      `
      import fs from "node:fs/promises";
      import { syncBuiltinESMExports } from "node:module";
      const open = fs.open;
      let changed = false;
      fs.open = async (path, ...args) => {
        if (!changed && String(path).includes("/module-records/definition/")) {
          changed = true;
          const destination = ${JSON.stringify(destination)};
          const original = await fs.readFile(destination);
          const replacement = destination + ".replacement";
          await fs.writeFile(replacement, original);
          await fs.rename(replacement, destination);
        }
        return open(path, ...args);
      };
      syncBuiltinESMExports();
    `,
    );
    const result = await runCliWithEnvironment(
      { NODE_OPTIONS: `--import=${pathToFileURL(hook).href}` },
      ...f.preview,
    );
    assert.equal(result.exitCode, 2, result.stdout + result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      code: "preview-input-changed",
    });
  });
}
