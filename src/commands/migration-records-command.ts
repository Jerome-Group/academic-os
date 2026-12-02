import { realpath } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  canonicalDefinitionPreviewPaths,
  projectCanonicalDefinition,
} from "../migration/canonical-definition-preview.js";
import {
  moduleRecordPreviewPaths,
  planModuleJsonRecords,
} from "../migration/module-records.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { resolveRecordModule } from "../mounted/resolve-record-module.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";

const usage =
  "Usage: academic-os migration records --root <module-root> [--canonical-definition --source-sha256 <sha256> --identity <file>] [--json]";

export async function runMigrationRecordsCommand(
  arguments_: string[],
  json: boolean,
) {
  const { values, flags } = parseArgumentTokens({
    arguments: arguments_,
    command: "records",
    valueFlags: ["--root", "--source-sha256", "--identity"],
    booleanFlags: ["--json", "--canonical-definition"],
    usage,
  });
  const input = values.get("--root");
  if (input === undefined)
    throw new OperationalError("invalid-arguments", usage);
  const identity = values.get("--identity");
  const expectedSourceSha256 = values.get("--source-sha256");
  if (flags.has("--canonical-definition")) {
    if (
      identity === undefined ||
      expectedSourceSha256 === undefined ||
      !/^[a-f0-9]{64}$/u.test(expectedSourceSha256)
    )
      throw new OperationalError("invalid-arguments", usage);
    const { root, module } = await resolveRecordModule(input);
    await printCanonicalDefinition(
      { root, module, identity, expectedSourceSha256 },
      json,
    );
    return;
  }
  if (identity !== undefined || expectedSourceSha256 !== undefined)
    throw new OperationalError("invalid-arguments", usage);
  const { root, module } = await resolveRecordModule(input);
  const plan = planModuleJsonRecords({
    module,
    files: await observeControlFiles(root, moduleRecordPreviewPaths),
  });
  if (json) process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  else {
    process.stdout.write(`${plan.module}: ${plan.outcome}\n`);
    for (const record of plan.records)
      process.stdout.write(
        `${record.kind}: ${record.outcome}${record.outcome === "refused" ? ` (${record.code})` : ""}\n`,
      );
  }
  if (plan.outcome === "refused") process.exitCode = 2;
}

async function printCanonicalDefinition(
  input: {
    root: string;
    module: string;
    identity: string;
    expectedSourceSha256: string;
  },
  json: boolean,
) {
  const identity = resolve(input.identity);
  const observeIdentity = async () => {
    const parent = await realpath(dirname(identity)).catch(() => undefined);
    return parent === undefined
      ? []
      : observeControlFiles(parent, [basename(identity)]);
  };
  const observe = () =>
    Promise.all([
      observeControlFiles(input.root, canonicalDefinitionPreviewPaths),
      observeIdentity(),
    ]);
  const [files, identityFiles] = await observe();
  const observedIdentity = identityFiles[0];
  const report = projectCanonicalDefinition({
    module: input.module,
    files,
    expectedSourceSha256: input.expectedSourceSha256,
    identityBytes:
      observedIdentity?.kind === "file"
        ? observedIdentity.bytes
        : new Uint8Array(),
  });
  const result =
    report.outcome === "projected" &&
    !isDeepStrictEqual([files, identityFiles], await observe())
      ? {
          schemaVersion: 1,
          module: input.module,
          authority: "unadmitted",
          effects: [],
          outcome: "refused",
          code: "preview-input-changed",
        }
      : report;
  if (json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else
    process.stdout.write(
      `${result.module}: ${result.outcome}${"code" in result ? ` (${result.code})` : " (unadmitted)"}\n`,
    );
  if (result.outcome === "refused") process.exitCode = 2;
}
