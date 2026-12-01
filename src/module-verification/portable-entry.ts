import { realpath } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type {
  InstalledReleaseAnchor,
  KitManifest,
  Plan,
  WireAction,
} from "../controls/generated/module-verification-1.js";
import { executeVerificationRun } from "./execute-run.js";
import {
  binding,
  malformed,
  maximumVerificationBytes,
  parseVerification,
  readJson,
  requireBinding,
  safePath,
  valueBinding,
  verificationProblem,
  type Binding,
} from "./packets.js";
import { readVerificationInput } from "./read-input.js";
import { verificationFailed } from "./verification-report.js";

const kitPath = ".agents/skills/verify";

async function readKitFile(root: string, path: string): Promise<Uint8Array> {
  if (!safePath(path)) malformed("The kit contains an invalid relative path.");
  const absolute = join(root, path);
  if ((await realpath(absolute)) !== absolute)
    malformed("Kit files must have ordinary paths inside the exported kit.");
  return readVerificationInput(absolute);
}

async function inspectKit(expected: string) {
  const root = await realpath(
    fileURLToPath(new URL("../../../", import.meta.url)),
  );
  const manifestBytes = await readKitFile(root, kitPath + "/manifest.json");
  const observed = binding(manifestBytes);
  requireBinding(
    "physical-kit-manifest",
    { byteLength: observed.byteLength, byteSha256: expected },
    observed,
    "stale-input",
  );
  const manifest = parseVerification<KitManifest>(
    readJson(manifestBytes),
    "KitManifest",
  );
  requireBinding("canonical-kit-manifest", valueBinding(manifest), observed);
  let declaredBytes = observed.byteLength;
  for (const { binding } of manifest.files) {
    declaredBytes += binding.byteLength;
    if (declaredBytes > maximumVerificationBytes)
      malformed("Kit files exceed the allowed verification size.");
  }
  const files = new Map<string, Binding>();
  let plan: Plan | undefined;
  let runtime: InstalledReleaseAnchor | undefined;
  for (const item of manifest.files) {
    if (files.has(item.path))
      malformed("The manifest contains a repeated path.");
    const contents = await readKitFile(root, item.path);
    const observedFile = binding(contents);
    requireBinding(item.path, item.binding, observedFile, "stale-input");
    files.set(item.path, observedFile);
    if (item.path === kitPath + "/plan.json")
      plan = parseVerification<Plan>(readJson(contents), "Plan");
    if (item.path === kitPath + "/runtime-release-anchor.json")
      runtime = parseVerification<InstalledReleaseAnchor>(
        readJson(contents),
        "InstalledReleaseAnchor",
      );
  }
  const runner = files.get(kitPath + "/run.mjs");
  const release = files.get(kitPath + "/runtime-release.json");
  if (!plan || !runtime || !runner || !release)
    malformed("The kit lacks a required plan or runtime file.");
  requireBinding("kit-plan", manifest.plan, valueBinding(plan));
  requireBinding(
    "planned-runtime",
    manifest.runtimeRelease,
    plan.runtimeRelease,
  );
  requireBinding("kit-runtime", manifest.runtimeRelease, runtime.release);
  requireBinding("runtime-package", runtime.release, release);
  requireBinding("runtime-runner", runtime.runner, runner);
  if (process.versions.node.split(".")[0] !== "24")
    malformed("The bound verification runtime requires Node 24.");
  return { manifest: observed, plan, files };
}

try {
  const [operation, ...args] = process.argv.slice(2);
  const { values } = parseArgs({
    args,
    options: {
      "manifest-sha256": { type: "string" },
      input: { type: "string" },
    },
  });
  const expected = values["manifest-sha256"];
  const input = values.input;
  if (
    (operation !== "doctor" && operation !== "drive") ||
    !expected ||
    !/^[a-f0-9]{64}$/u.test(expected) ||
    (operation === "doctor" ? input !== undefined : !input)
  )
    malformed(
      "Usage: run.mjs doctor --manifest-sha256 <digest from compilation>\n       run.mjs drive --manifest-sha256 <digest from compilation> --input <run-packet-file|->",
    );
  const kit = await inspectKit(expected);
  if (operation === "doctor") {
    process.stdout.write(
      JSON.stringify({
        kind: "healthy",
        scope: "kit-structure",
        manifest: kit.manifest,
        verifiedFiles: kit.files.size,
        plannedChecks: kit.plan.checks.map(({ id }) => id),
      }) + "\n",
    );
  } else {
    if (!input) malformed("Supply the exact verification run packet.");
    const packet = parseVerification<WireAction>(
      readJson(await readVerificationInput(input)),
      "WireAction",
    );
    if (packet.action !== "run") malformed("Expected a verification run.");
    requireBinding(
      "exported verification kit",
      kit.manifest,
      packet.kit.digest,
      "stale-input",
    );
    const report = await executeVerificationRun(packet);
    process.stdout.write(JSON.stringify(report) + "\n");
    if (verificationFailed(report)) process.exitCode = 2;
  }
} catch (error) {
  process.stdout.write(JSON.stringify(verificationProblem(error)) + "\n");
  process.exitCode = 2;
}
