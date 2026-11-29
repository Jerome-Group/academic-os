import {
  workspaceCandidates,
  observe,
  parsePlan,
  parseObservation,
  type Entry,
  type Plan,
  type Observation,
} from "./learning-workspace-plan.js";
import { link, lstat, mkdir, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { sha256 } from "../controls/canonical-json.js";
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
import { line } from "./record-activation-plan.js";
import {
  activationRootIdentity,
  readableSource,
  refusal,
} from "./record-activation-snapshot.js";

export async function completeLearningWorkspace(
  input: RecordRequest,
  planSha256?: string,
) {
  if (planSha256 !== undefined && !/^[a-f0-9]{64}$/u.test(planSha256))
    throw refusal("An exact staged workspace plan digest is required.");
  const target = await configuredRecordTarget(input);
  return withModuleRecordOwner(target, async () => {
    if (isContainedBy(target.moduleRoot, target.stateRoot))
      throw refusal("Workspace state must be outside the Module.");
    const candidates = await workspaceCandidates(input.module);
    const rootIdentity = await activationRootIdentity(target.moduleRoot);
    const selection = await readMountedRecordSelection(
      target.moduleRoot,
      input.module,
      input.semester,
    );
    if (selection.kind !== "selected")
      throw refusal("Workspace completion requires selected Module records.");
    const parent = join(target.stateRoot, "module-workspace-completions");
    await privateDirectory(parent);
    if (planSha256 === undefined) {
      const entries: Entry[] = [];
      for (const [path, candidate] of candidates)
        entries.push({
          path,
          kind: candidate === null ? "directory" : "file",
          candidateSha256: candidate === null ? null : sha256(candidate),
          before: await observe(
            target.moduleRoot,
            path,
            candidate === null ? "directory" : "file",
          ),
        });
      const plan: Plan = {
        schemaVersion: 1,
        module: input.module,
        semester: input.semester,
        rootSha256: sha256(Buffer.from(target.moduleRoot)),
        rootIdentity: await activationRootIdentity(target.moduleRoot),
        selectorSha256: selection.selectorSha256,
        entries,
      };
      const bytes = line(plan),
        digest = sha256(bytes),
        directory = join(parent, digest);
      await privateDirectory(directory);
      for (const [index, entry] of entries.entries()) {
        const candidate = candidates.get(entry.path);
        if (entry.before.kind === "absent" && candidate != null)
          await retainExactFile(
            join(directory, `${index}.candidate`),
            candidate,
          );
      }
      await checkAuthority();
      for (const entry of entries)
        if (
          !line(
            await observe(target.moduleRoot, entry.path, entry.kind),
          ).equals(line(entry.before))
        )
          throw refusal("Workspace changed while staging.");
      await retainExactFile(join(directory, "plan.json"), bytes);
      return report(plan, digest, "staged");
    }
    const directory = join(parent, planSha256);
    await privateDirectory(directory, false);
    const bytes = readableSource(
      await observeControlFiles(directory, ["plan.json"]),
      "plan.json",
    );
    if (sha256(bytes) !== planSha256)
      throw refusal("Workspace stage differs from the approved plan digest.");
    const plan = parsePlan(bytes, candidates);
    if (
      plan.module !== input.module ||
      plan.semester !== input.semester ||
      plan.rootSha256 !== sha256(Buffer.from(target.moduleRoot)) ||
      plan.selectorSha256 !== selection.selectorSha256 ||
      !line(plan.rootIdentity).equals(
        line(await activationRootIdentity(target.moduleRoot)),
      )
    )
      throw refusal(
        "Workspace plan offering, authority or root identity changed.",
      );
    const claims = new Map<string, Observation>();
    for (const [index, entry] of plan.entries.entries()) {
      const claimPath = `${index}.claim.json`;
      const observed = await observeControlFiles(directory, [claimPath]);
      if (observed.length) {
        const claim = parseObservation(readableSource(observed, claimPath));
        if (
          claim.kind !== entry.kind ||
          (claim.kind === "file" && claim.sha256 !== entry.candidateSha256)
        )
          throw refusal("Workspace claim differs from its planned candidate.");
        claims.set(entry.path, claim);
      }
      if (entry.before.kind === "absent" && entry.kind === "file") {
        const candidate = readableSource(
          await observeControlFiles(directory, [`${index}.candidate`]),
          `${index}.candidate`,
        );
        if (
          sha256(candidate) !== entry.candidateSha256 ||
          !candidate.equals(candidates.get(entry.path) ?? Buffer.alloc(0))
        )
          throw refusal("Staged workspace candidate changed.");
      }
    }
    const entriesByPath = new Map(
      plan.entries.map((entry) => [entry.path, entry]),
    );
    const checkEntry = async (entry: Entry, recover: boolean) => {
      const actual = await observe(target.moduleRoot, entry.path, entry.kind);
      const expected = claims.get(entry.path) ?? entry.before;
      if (!line(actual).equals(line(expected))) {
        if (!recover)
          throw refusal(
            `Workspace path changed before creation: ${entry.path}.`,
          );
        // A file linked before interruption remains bound to its retained mounted alias.
        const index = plan.entries.indexOf(entry),
          alias = aliasPath(entry.path, planSha256, index);
        const aliasObservation = await observe(
          target.moduleRoot,
          alias,
          "file",
        );
        const aliasClaim = await observeControlFiles(directory, [
          `${index}.alias.json`,
        ]);
        if (
          entry.before.kind !== "absent" ||
          entry.kind !== "file" ||
          claims.has(entry.path) ||
          actual.kind !== "file" ||
          aliasObservation.kind !== "file" ||
          !line(actual).equals(line(aliasObservation)) ||
          actual.sha256 !== entry.candidateSha256 ||
          !readableSource(aliasClaim, `${index}.alias.json`).equals(
            line(aliasObservation),
          )
        )
          throw refusal(
            `Workspace path changed or lacks an owned claim: ${entry.path}.`,
          );
        await retainExactFile(
          join(directory, `${index}.claim.json`),
          line(actual),
        );
        claims.set(entry.path, actual);
      }
    };
    const check = async () => {
      await checkAuthority();
      for (const entry of plan.entries) await checkEntry(entry, true);
    };
    const checkOperation = async (entry: Entry) => {
      await checkAuthority();
      const parts = entry.path.split("/");
      for (let length = 1; length <= parts.length; length++) {
        const path = parts.slice(0, length).join("/");
        const planned = entriesByPath.get(path);
        if (planned === undefined)
          throw refusal("Workspace ancestor is not in the approved plan.");
        await checkEntry(planned, false);
      }
    };
    await check();
    await retainExactFile(
      join(directory, "apply-intent.json"),
      line({ schemaVersion: 1, planSha256 }),
    );
    for (const [index, entry] of plan.entries.entries()) {
      if (entry.before.kind !== "absent" || claims.has(entry.path)) continue;
      await retainExactFile(
        join(directory, `${index}.intent.json`),
        line({
          path: entry.path,
          kind: entry.kind,
          candidateSha256: entry.candidateSha256,
        }),
      );
      await checkOperation(entry);
      const absolute = join(target.moduleRoot, entry.path);
      await ordinaryDirectory(dirname(absolute));
      if (entry.kind === "directory") await mkdir(absolute, { mode: 0o700 });
      else {
        const candidate = candidates.get(entry.path);
        if (candidate == null) throw refusal("Missing workspace candidate.");
        const relativeAlias = aliasPath(entry.path, planSha256, index);
        const alias = join(target.moduleRoot, relativeAlias);
        const existingAlias = await observe(
          target.moduleRoot,
          relativeAlias,
          "file",
        );
        if (existingAlias.kind !== "absent") {
          const aliasClaim = readableSource(
            await observeControlFiles(directory, [`${index}.alias.json`]),
            `${index}.alias.json`,
          );
          if (!aliasClaim.equals(line(existingAlias)))
            throw refusal("Workspace alias lacks an exact owned claim.");
        }
        await retainExactFile(alias, candidate);
        await retainExactFile(
          join(directory, `${index}.alias.json`),
          line(await observe(target.moduleRoot, relativeAlias, "file")),
        );
        await checkOperation(entry);
        await link(alias, absolute);
      }
      await syncDirectory(dirname(absolute));
      const claim = await observe(target.moduleRoot, entry.path, entry.kind);
      if (
        claim.kind === "absent" ||
        (claim.kind === "file" && claim.sha256 !== entry.candidateSha256)
      )
        throw refusal("Created workspace candidate failed readback.");
      await retainExactFile(
        join(directory, `${index}.claim.json`),
        line(claim),
      );
      claims.set(entry.path, claim);
    }
    await check();
    for (const [index, entry] of plan.entries.entries()) {
      if (entry.before.kind !== "absent" || entry.kind !== "file") continue;
      const relativeAlias = aliasPath(entry.path, planSha256, index);
      const alias = await observe(target.moduleRoot, relativeAlias, "file");
      if (alias.kind === "absent") continue;
      if (!line(alias).equals(line(claims.get(entry.path))))
        throw refusal("Workspace alias identity changed; retained.");
      await unlink(join(target.moduleRoot, relativeAlias));
      await syncDirectory(dirname(join(target.moduleRoot, entry.path)));
    }
    await check();
    await retainExactFile(
      join(directory, "receipt.json"),
      line({ ...report(plan, planSha256, "completed"), claims: [...claims] }),
    );
    return report(plan, planSha256, "completed");

    async function checkAuthority() {
      const fresh = await configuredRecordTarget(input);
      const current = await readMountedRecordSelection(
        target.moduleRoot,
        input.module,
        input.semester,
      );
      if (
        fresh.moduleRoot !== target.moduleRoot ||
        fresh.stateRoot !== target.stateRoot ||
        current.kind !== "selected" ||
        current.selectorSha256 !== selection.selectorSha256 ||
        !line(await activationRootIdentity(target.moduleRoot)).equals(
          line(rootIdentity),
        )
      )
        throw refusal("Workspace target or selected authority changed.");
    }
  });
}

function aliasPath(path: string, digest: string, index: number) {
  return `${dirname(path)}/.workspace-${digest}-${index}`;
}
async function privateDirectory(path: string, create = true) {
  await ordinaryDirectory(path, create);
  const stat = await lstat(path);
  if ((stat.mode & 0o777) !== 0o700 || stat.uid !== process.getuid?.())
    throw refusal("Workspace stage must be private and owned by this user.");
}
function report(
  plan: Plan,
  planSha256: string,
  outcome: "staged" | "completed",
) {
  return {
    schemaVersion: 1,
    outcome,
    module: plan.module,
    semester: plan.semester,
    planSha256,
    selectorSha256: plan.selectorSha256,
    operations: plan.entries
      .filter((x) => x.before.kind === "absent")
      .map(({ path, kind, candidateSha256 }) => ({
        path,
        kind,
        candidateSha256,
      })),
    preserved: plan.entries
      .filter((x) => x.before.kind !== "absent")
      .map(({ path }) => path),
  };
}
