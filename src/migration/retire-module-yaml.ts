import { withYamlRetirementMover } from "./move-retired-yaml.js";
import {
  retirementRoles,
  validateRetirementPlan,
  type YamlRetirementPlan,
} from "./module-yaml-retirement-plan.js";
import { lstat, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { retiredModuleYamlDirectory } from "../controls/authority-paths.js";
import { sha256 } from "../controls/canonical-json.js";
import { selectedRecordReferences } from "../controls/record-selection.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { withModuleRecordOwner } from "../mounted/module-record-owner.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { readMountedRecordSelection } from "../mounted/read-mounted-record-selection.js";
import {
  ordinaryDirectory,
  retainExactFile,
  syncDirectory,
} from "../mounted/retain-exact-record.js";
import {
  configuredRecordTarget,
  type RecordRequest,
} from "./activate-module-records.js";
import { projectModuleRecord, type RecordKind } from "./module-records.js";
import {
  line,
  validateActivationCandidates,
} from "./record-activation-plan.js";
import {
  activationRootIdentity,
  readableSource,
  recordSnapshot,
  refusal,
} from "./record-activation-snapshot.js";

export async function retireModuleYaml(
  input: RecordRequest & { backupRoot: string; planSha256?: string },
  apply: boolean,
) {
  const target = await configuredRecordTarget(input);
  return withModuleRecordOwner(target, async () => {
    if (
      !isAbsolute(input.backupRoot) ||
      (await realpath(input.backupRoot)) !== input.backupRoot
    )
      throw refusal(
        "YAML retirement requires a canonical absolute independent backup root.",
      );
    await ordinaryDirectory(input.backupRoot);
    const backup = await lstat(input.backupRoot);
    const module = await lstat(target.moduleRoot);
    if (
      backup.dev === module.dev ||
      isContainedBy(target.driveMount, input.backupRoot) ||
      isContainedBy(input.backupRoot, target.moduleRoot)
    )
      throw refusal(
        "YAML backup must be outside Drive on an independent filesystem.",
      );
    const selected = await readMountedRecordSelection(
      target.moduleRoot,
      input.module,
      target.semester,
    );
    if (selected.kind !== "selected")
      throw refusal("YAML retirement requires valid selected JSON records.");
    const parent = join(target.stateRoot, "module-yaml-retirements");
    let plan: YamlRetirementPlan;
    if (apply) {
      if (!input.planSha256 || !/^[a-f0-9]{64}$/u.test(input.planSha256))
        throw refusal(
          "Apply requires the exact staged YAML retirement plan digest.",
        );
      const bytes = readableSource(
        await observeControlFiles(join(parent, input.planSha256), [
          "plan.json",
        ]),
        "plan.json",
      );
      if (sha256(bytes) !== input.planSha256)
        throw refusal("YAML retirement plan digest differs.");
      const value: unknown = JSON.parse(bytes.toString("utf8"));
      if (!validateRetirementPlan(value))
        throw refusal("Invalid YAML retirement plan.");
      plan = value;
      if (!line(plan).equals(bytes))
        throw refusal("YAML retirement plan is not canonical.");
    } else {
      const snapshot = await recordSnapshot(
        target.moduleRoot,
        retirementRoles.map(([, path]) => path),
      );
      const sources: YamlRetirementPlan["sources"] = [];
      const definitionReference = selectedRecordReferences(
        selected.selector,
      ).find(({ kind }) => kind === "definition");
      if (!definitionReference)
        throw refusal("Selected Definition lineage is missing.");
      let definitionDigest = definitionReference.digest;
      let definitionBytes = readableSource(
        await observeControlFiles(target.moduleRoot, [
          definitionReference.path,
        ]),
        definitionReference.path,
      );
      for (const [role, path] of retirementRoles) {
        const assertion = snapshot.assertions.find(
          (item) => item.path === path,
        );
        if (!assertion) throw refusal(`Missing retirement assertion: ${role}.`);
        let recordSha256: string | null = null;
        if (assertion.sha256 !== null) {
          const bytes = readableSource(snapshot.files, path);
          const projected = projectModuleRecord(role, input.module, bytes);
          if (projected.outcome !== "projected")
            throw refusal(
              `YAML retirement has no valid JSON lineage: ${role}.`,
            );
          recordSha256 = sha256(projected.bytes);
          const historyPath = `.academic-os/module-records/${role}/${recordSha256}.json`;
          const historical = readableSource(
            await observeControlFiles(target.moduleRoot, [historyPath]),
            historyPath,
          );
          if (!historical.equals(Buffer.from(projected.bytes)))
            throw refusal(`YAML retirement JSON lineage differs: ${role}.`);
          if (role === "definition") {
            definitionDigest = recordSha256;
            definitionBytes = historical;
          }
          const historicalCandidates = new Map<string, Buffer>([
            ["definition", definitionBytes],
            [role, historical],
          ]);
          validateActivationCandidates(
            input.module,
            {
              ...selected.selector,
              records: {
                definition: definitionDigest,
                "source-map": null,
                "task-register": null,
                "textbook-register": null,
                [role]: recordSha256,
              },
            },
            historicalCandidates,
          );
        }
        sources.push({ role, ...assertion, recordSha256 });
      }
      plan = {
        schemaVersion: 1,
        sourceFormat: "yaml",
        module: input.module,
        semester: input.semester,
        moduleRoot: target.moduleRoot,
        backupRoot: input.backupRoot,
        rootIdentity: await activationRootIdentity(target.moduleRoot),
        backupIdentity: { dev: backup.dev, ino: backup.ino },
        selectorSha256: selected.selectorSha256,
        sources,
      };
    }
    if (
      plan.module !== input.module ||
      plan.semester !== input.semester ||
      plan.moduleRoot !== target.moduleRoot ||
      plan.backupRoot !== input.backupRoot ||
      plan.selectorSha256 !== selected.selectorSha256 ||
      !line(plan.backupIdentity).equals(
        line({ dev: backup.dev, ino: backup.ino }),
      ) ||
      !line(plan.sources.map(({ role, path }) => [role, path])).equals(
        line(retirementRoles),
      )
    )
      throw refusal("YAML retirement plan names a changed target or selector.");
    const digest = sha256(line(plan));
    const stage = join(parent, digest),
      backupDirectory = join(input.backupRoot, digest);
    const captureRoot = join(
      target.moduleRoot,
      retiredModuleYamlDirectory,
      digest,
    );
    const capturePath = (role: RecordKind) =>
      join(captureRoot, role, "original.bytes");
    async function check() {
      const fresh = await configuredRecordTarget(input);
      if (
        fresh.moduleRoot !== target.moduleRoot ||
        fresh.stateRoot !== target.stateRoot ||
        !line(await activationRootIdentity(target.moduleRoot)).equals(
          line(plan.rootIdentity),
        )
      )
        throw refusal("Module root changed during YAML retirement.");
      const current = await readMountedRecordSelection(
        target.moduleRoot,
        input.module,
        target.semester,
      );
      if (
        current.kind !== "selected" ||
        current.selectorSha256 !== plan.selectorSha256
      )
        throw refusal("Selected JSON changed during YAML retirement.");
      await ordinaryDirectory(input.backupRoot);
      const b = await lstat(input.backupRoot);
      if (!line({ dev: b.dev, ino: b.ino }).equals(line(plan.backupIdentity)))
        throw refusal("YAML backup root changed.");
      for (const entry of plan.sources) {
        if (entry.recordSha256 !== null) {
          const path = `.academic-os/module-records/${entry.role}/${entry.recordSha256}.json`;
          if (
            sha256(
              readableSource(
                await observeControlFiles(target.moduleRoot, [path]),
                path,
              ),
            ) !== entry.recordSha256
          )
            throw refusal(`Historical JSON lineage changed: ${entry.role}.`);
        }
        const live = await recordSnapshot(target.moduleRoot, [entry.path]);
        const now = live.assertions[0];
        if (!now) throw refusal(`Missing live observation: ${entry.role}.`);
        if (now.sha256 !== null) {
          if (
            now.sha256 !== entry.sha256 ||
            !line(now.metadata).equals(line(entry.metadata))
          )
            throw refusal(`YAML changed after staging: ${entry.role}.`);
        } else if (entry.sha256 !== null) {
          const captured = await readCapture(entry.role);
          const capturedMetadata = (
            await recordSnapshot(target.moduleRoot, [
              capturePath(entry.role).slice(target.moduleRoot.length + 1),
            ])
          ).assertions[0]?.metadata;
          if (
            !line(capturedMetadata).equals(line(entry.metadata)) ||
            sha256(captured) !== entry.sha256
          )
            throw refusal(`Missing exact mounted recovery: ${entry.role}.`);
        }
      }
    }
    async function readCapture(role: RecordKind) {
      const path = capturePath(role);
      const observed = await recordSnapshot(target.moduleRoot, [
        path.slice(target.moduleRoot.length + 1),
      ]);
      return readableSource(
        observed.files,
        path.slice(target.moduleRoot.length + 1),
      );
    }
    await check();
    if (!apply) {
      await ordinaryDirectory(parent, true);
      await ordinaryDirectory(stage, true);
      for (const entry of plan.sources)
        if (entry.sha256 !== null)
          await retainExactFile(
            join(stage, `${entry.role}.yaml`),
            readableSource(
              await observeControlFiles(target.moduleRoot, [entry.path]),
              entry.path,
            ),
          );
      await retainExactFile(join(stage, "plan.json"), line(plan));
      await check();
      return {
        schemaVersion: 1,
        outcome: "staged",
        planSha256: digest,
        selectorSha256: plan.selectorSha256,
        roles: plan.sources.map(({ role, sha256, recordSha256 }) => ({
          role,
          sha256,
          recordSha256,
        })),
      };
    }
    if (plan.sources.every(({ sha256 }) => sha256 === null)) {
      return {
        schemaVersion: 1,
        outcome: "current",
        planSha256: digest,
        selectorSha256: plan.selectorSha256,
      };
    }
    await ordinaryDirectory(backupDirectory, true);
    for (const entry of plan.sources)
      if (entry.sha256 !== null) {
        const bytes = readableSource(
          await observeControlFiles(stage, [`${entry.role}.yaml`]),
          `${entry.role}.yaml`,
        );
        if (sha256(bytes) !== entry.sha256)
          throw refusal(`Staged YAML backup differs: ${entry.role}.`);
        await retainExactFile(
          join(backupDirectory, `${entry.role}.yaml`),
          bytes,
        );
      }
    await retainExactFile(join(backupDirectory, "plan.json"), line(plan));
    async function verifyBackups() {
      for (const entry of plan.sources)
        if (entry.sha256 !== null) {
          const bytes = readableSource(
            await observeControlFiles(backupDirectory, [`${entry.role}.yaml`]),
            `${entry.role}.yaml`,
          );
          if (sha256(bytes) !== entry.sha256)
            throw refusal(
              `Independent YAML backup readback differs: ${entry.role}.`,
            );
        }
    }
    await verifyBackups();
    await check();
    await ordinaryDirectory(join(target.moduleRoot, ".academic-os"));
    await ordinaryDirectory(dirname(captureRoot), true);
    await ordinaryDirectory(captureRoot, true);
    return withYamlRetirementMover(stage, async (move) => {
      for (const entry of plan.sources) {
        if (entry.sha256 === null) continue;
        await check();
        const live = (await recordSnapshot(target.moduleRoot, [entry.path]))
          .assertions[0];
        if (live?.sha256 === null) {
          await syncDirectory(dirname(join(target.moduleRoot, entry.path)));
          await syncDirectory(dirname(capturePath(entry.role)));
          continue;
        }
        const directory = dirname(capturePath(entry.role));
        // A per-role intent permits retry before the unused capture name is taken.
        await ordinaryDirectory(directory, true);
        await retainExactFile(
          join(directory, "intent.json"),
          line({ planSha256: digest, role: entry.role }),
        );
        if (
          (await observeControlFiles(directory, ["original.bytes"])).length > 0
        )
          throw refusal(`Mounted recovery name already exists: ${entry.role}.`);
        await syncDirectory(captureRoot);
        await check();
        await verifyBackups();
        await ordinaryDirectory(captureRoot);
        await ordinaryDirectory(directory);
        if (entry.metadata === null)
          throw refusal(`Missing source identity: ${entry.role}.`);
        await move({
          sourceDirectory: dirname(join(target.moduleRoot, entry.path)),
          targetDirectory: directory,
          sourceName: basename(entry.path),
          sourceIdentity: entry.metadata,
        });
        await syncDirectory(dirname(join(target.moduleRoot, entry.path)));
        await syncDirectory(directory);
        const captured = await readCapture(entry.role);
        const metadata = await lstat(capturePath(entry.role));
        if (
          sha256(captured) !== entry.sha256 ||
          metadata.ino !== entry.metadata?.ino ||
          metadata.dev !== entry.metadata.dev
        )
          throw refusal(
            `Concurrent YAML change captured; preserve mounted recovery and backup: ${entry.role}.`,
          );
        await check();
      }
      await check();
      await verifyBackups();
      const report = {
        schemaVersion: 1,
        outcome: "retired",
        planSha256: digest,
        selectorSha256: plan.selectorSha256,
        backupDirectory,
        captureRoot,
      };
      await retainExactFile(join(stage, "receipt.json"), line(report));
      return report;
    });
  });
}
