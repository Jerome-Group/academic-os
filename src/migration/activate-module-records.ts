import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { resolveConfiguredAuditTarget } from "../cohort/index.js";
import { loadLocalConfig } from "../config/index.js";
import { semesterNumber } from "../conformance/validate-definition.js";
import { sha256 } from "../controls/index.js";
import {
  recordSelectorPath,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { withModuleRecordOwner } from "../mounted/module-record-owner.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { readMountedRecordSelection } from "../mounted/read-mounted-record-selection.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import {
  ordinaryDirectory,
  retainExactFile,
} from "../mounted/retain-exact-record.js";
import {
  moduleRecordPreviewPaths,
  projectModuleRecord,
} from "./module-records.js";
import {
  type ActivationPlan,
  buildActivationPlan,
  line,
  parseActivationPlan,
  validateActivationCandidates,
} from "./record-activation-plan.js";
import {
  activationRootIdentity,
  readableSource,
  recordSnapshot,
  refusal,
} from "./record-activation-snapshot.js";

export type RecordRequest = {
  configPath: string;
  semester: string;
  module: string;
};
export async function configuredRecordTarget(input: RecordRequest) {
  const config = await loadLocalConfig(input.configPath);
  if (!("activeSemester" in config))
    throw refusal("Record activation requires a cohort configuration.");
  const resolved = await resolveTarget(
    resolveConfiguredAuditTarget(config, input.semester, input.module),
  );
  if ((await realpath(resolved.moduleRoot)) !== resolved.moduleRoot)
    throw refusal("Module root moved.");
  return resolved;
}
async function privateDirectory(path: string, create = false) {
  await ordinaryDirectory(path, create);
  const metadata = await lstat(path);
  if ((metadata.mode & 0o777) !== 0o700 || metadata.uid !== process.getuid?.())
    throw refusal(
      "Activation state must be private and owned by the current user.",
    );
}
async function stageDirectory(state: string, digest: string) {
  const parent = join(state, "module-record-activations");
  await privateDirectory(parent, true);
  const directory = join(parent, digest);
  await privateDirectory(directory, true);
  return directory;
}
export async function stageModuleRecords(input: RecordRequest) {
  const resolved = await configuredRecordTarget(input);
  return withModuleRecordOwner(resolved, async () => {
    const { plan, originals, candidates } = await buildActivationPlan(
      resolved.moduleRoot,
      input.module,
      input.semester,
    );
    const digest = sha256(line(plan));
    const directory = await stageDirectory(resolved.stateRoot, digest);
    for (const record of plan.records) {
      await retainExactFile(
        join(directory, `${record.kind}.yaml`),
        readableMap(originals, record.kind),
      );
      await retainExactFile(
        join(directory, `${record.kind}.json`),
        readableMap(candidates, record.kind),
      );
    }
    await checkCurrent(resolved.moduleRoot, plan, false);
    await retainExactFile(join(directory, "plan.json"), line(plan));
    await verifyArtifacts(directory, plan);
    return {
      schemaVersion: 1,
      outcome: "staged",
      module: input.module,
      semester: input.semester,
      planSha256: digest,
      selectorSha256: sha256(line(plan.selector)),
    };
  });
}
export async function applyModuleRecords(
  input: RecordRequest & { planSha256: string },
) {
  if (!/^[a-f0-9]{64}$/u.test(input.planSha256))
    throw refusal("Apply requires one exact staged plan digest.");
  const resolved = await configuredRecordTarget(input);
  return withModuleRecordOwner(resolved, async () => {
    const directory = await stageDirectory(
      resolved.stateRoot,
      input.planSha256,
    );
    const plan = parseActivationPlan(
      readableSource(
        await observeControlFiles(directory, ["plan.json"]),
        "plan.json",
      ),
      input.planSha256,
    );
    if (
      plan.module !== input.module ||
      plan.semester !== input.semester ||
      plan.rootSha256 !== sha256(Buffer.from(resolved.moduleRoot))
    )
      throw refusal("Staged plan names a different configured Module.");
    if (plan.selector.identity.semester !== semesterNumber(resolved.semester))
      throw refusal(
        `Staged offering differs from configured semester ${resolved.semester}.`,
      );
    const candidates = await verifyArtifacts(directory, plan);
    const intent = line({
      schemaVersion: 1,
      planSha256: input.planSha256,
      selectorSha256: sha256(line(plan.selector)),
    });
    const previousIntent = await observeControlFiles(directory, [
      "apply-intent.json",
    ]);
    if (
      previousIntent.length > 0 &&
      !readableSource(previousIntent, "apply-intent.json").equals(intent)
    )
      throw refusal("Activation intent conflicts with the staged plan.");
    const authority = await readMountedRecordSelection(
      resolved.moduleRoot,
      input.module,
      resolved.semester,
    );
    if (authority.kind === "selected") {
      if (
        previousIntent.length === 0 ||
        authority.selectorSha256 !== sha256(line(plan.selector))
      )
        throw refusal(
          "A different or unowned selector already owns this Module.",
        );
      await checkCurrent(resolved.moduleRoot, plan, true);
      return finish("already-selected");
    }
    if (authority.kind !== "legacy")
      throw refusal("Native controls already own this Module.");
    await checkCurrent(resolved.moduleRoot, plan, false);
    const references = selectedRecordReferences(plan.selector);
    if (
      previousIntent.length === 0 &&
      (
        await observeControlFiles(
          resolved.moduleRoot,
          references.map((ref) => ref.path),
        )
      ).length > 0
    )
      throw refusal(
        "An immutable record name already exists outside this activation intent.",
      );
    await retainExactFile(join(directory, "apply-intent.json"), intent);
    for (const ref of references) {
      await checkCurrent(resolved.moduleRoot, plan, false);
      for (const path of [
        ".academic-os",
        ".academic-os/module-records",
        `.academic-os/module-records/${ref.kind}`,
      ])
        await ordinaryDirectory(join(resolved.moduleRoot, path), true);
      await retainExactFile(
        join(resolved.moduleRoot, ref.path),
        readableMap(candidates, ref.kind),
      );
    }
    await checkCurrent(resolved.moduleRoot, plan, false);
    return finish("selected");

    async function finish(outcome: "selected" | "already-selected") {
      const currentTarget = await configuredRecordTarget(input);
      if (
        currentTarget.moduleRoot !== resolved.moduleRoot ||
        currentTarget.stateRoot !== resolved.stateRoot
      )
        throw refusal("Configured target changed during activation.");
      if (outcome === "selected") {
        const disk = await observeControlFiles(
          resolved.moduleRoot,
          selectedRecordReferences(plan.selector).map((ref) => ref.path),
        );
        const reread = new Map(
          selectedRecordReferences(plan.selector).map((ref) => [
            ref.kind,
            readableSource(disk, ref.path),
          ]),
        );
        validateActivationCandidates(input.module, plan.selector, reread);
        await checkCurrent(resolved.moduleRoot, plan, false);
      }
      await retainExactFile(
        join(resolved.moduleRoot, recordSelectorPath),
        line(plan.selector),
      );
      const selected = await readMountedRecordSelection(
        resolved.moduleRoot,
        input.module,
        resolved.semester,
      );
      if (
        selected.kind !== "selected" ||
        selected.selectorSha256 !== sha256(line(plan.selector))
      )
        throw refusal(
          "Activation selector readback is uncertain; retain the exact stage and intent.",
        );
      const afterSources = await checkCurrent(resolved.moduleRoot, plan, true);
      const beforeSources = plan.assertions.filter(
        (item) => item.path !== recordSelectorPath,
      );
      const receipt = {
        schemaVersion: 1,
        planSha256: input.planSha256,
        module: input.module,
        semester: input.semester,
        before: { authority: "legacy", sources: beforeSources },
        after: {
          authority: "selected",
          selectorSha256: selected.selectorSha256,
          sources: afterSources,
        },
      };
      await retainExactFile(join(directory, "receipt.json"), line(receipt));
      return {
        schemaVersion: 1,
        outcome,
        module: input.module,
        semester: input.semester,
        planSha256: input.planSha256,
        selectorSha256: selected.selectorSha256,
      };
    }
  });
}
async function checkCurrent(
  root: string,
  plan: ActivationPlan,
  selected: boolean,
) {
  if (!line(await activationRootIdentity(root)).equals(line(plan.rootIdentity)))
    throw refusal("Module target identity changed after staging.");
  const paths = moduleRecordPreviewPaths.filter(
    (path) => !selected || path !== recordSelectorPath,
  );
  const expected = plan.assertions.filter(
    (item) => !selected || item.path !== recordSelectorPath,
  );
  const current = (await recordSnapshot(root, paths)).assertions;
  if (
    !line(expected.map((item) => item.path)).equals(line(paths)) ||
    !line(current).equals(line(expected))
  )
    throw refusal(
      "Module source, optional presence, metadata or authority changed after staging.",
    );
  return current;
}
async function verifyArtifacts(directory: string, plan: ActivationPlan) {
  const paths = plan.records.flatMap((record) => [
    `${record.kind}.yaml`,
    `${record.kind}.json`,
  ]);
  const files = await observeControlFiles(directory, paths);
  const candidates = new Map<string, Buffer>();
  for (const record of plan.records) {
    const original = readableSource(files, `${record.kind}.yaml`);
    const candidate = readableSource(files, `${record.kind}.json`);
    const source = plan.assertions.find(
      (item) => item.path === record.sourcePath,
    );
    const projection = projectModuleRecord(record.kind, plan.module, original);
    if (
      source?.sha256 !== record.sourceSha256 ||
      source.metadata === null ||
      sha256(original) !== record.sourceSha256 ||
      sha256(candidate) !== record.candidateSha256 ||
      plan.selector.records[record.kind] !== record.candidateSha256 ||
      projection.outcome !== "projected" ||
      !Buffer.from(projection.bytes).equals(candidate)
    )
      throw refusal(
        "Staged original, projection or source assertion differs from the plan.",
      );
    candidates.set(record.kind, candidate);
  }
  if (
    candidates.size !== plan.records.length ||
    candidates.size !== selectedRecordReferences(plan.selector).length
  )
    throw refusal("Activation artifact set differs from its selector.");
  validateActivationCandidates(plan.module, plan.selector, candidates);
  return candidates;
}
function readableMap(map: ReadonlyMap<string, Buffer>, key: string) {
  const bytes = map.get(key);
  if (bytes === undefined) throw refusal(`Missing staged record ${key}.`);
  return bytes;
}
