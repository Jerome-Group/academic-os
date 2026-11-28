import { constants, open } from "node:fs/promises";
import { dirname, join } from "node:path";
import { validateDefinition } from "../conformance/validate-definition.js";
import { isRecord } from "../conformance/value-shape.js";
import { sha256 } from "../controls/canonical-json.js";
import {
  recordSelectorPath,
  selectedRecordReferences,
} from "../controls/record-selection.js";
import { readStrictJson } from "../controls/strict-json.js";
import { withModuleRecordOwner } from "../mounted/module-record-owner.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";
import { readMountedRecordSelection } from "../mounted/read-mounted-record-selection.js";
import { replaceMountedFile } from "../mounted/replace-mounted-file.js";
import {
  ordinaryDirectory,
  retainExactFile,
  syncDirectory,
} from "../mounted/retain-exact-record.js";
import {
  configuredRecordTarget,
  type RecordRequest,
} from "./activate-module-records.js";
import {
  line,
  validateActivationCandidates,
} from "./record-activation-plan.js";
import {
  activationRootIdentity,
  readableSource,
  refusal,
} from "./record-activation-snapshot.js";

export type WritableRecordRole =
  | "definition"
  | "source-map"
  | "textbook-register";
type Request = RecordRequest & {
  role: WritableRecordRole;
  candidatePath: string;
  expectedSelectorSha256: string;
  candidateSha256: string;
};

export async function updateSelectedRecord(input: Request, apply: boolean) {
  if (
    ![input.expectedSelectorSha256, input.candidateSha256].every((x) =>
      /^[a-f0-9]{64}$/u.test(x),
    )
  )
    throw refusal(
      "An exact current selector and candidate digest are required.",
    );
  if (!["definition", "source-map", "textbook-register"].includes(input.role))
    throw refusal("This action cannot write Task records.");
  const target = await configuredRecordTarget(input);
  return withModuleRecordOwner(target, async () => {
    const rootIdentity = line(await activationRootIdentity(target.moduleRoot));
    const previous = await readMountedRecordSelection(
      target.moduleRoot,
      input.module,
      target.semester,
    );
    if (previous.kind !== "selected")
      throw refusal("This action requires selected JSON records.");
    const candidate = await readCandidate(input.candidatePath);
    if (sha256(candidate) !== input.candidateSha256)
      throw refusal("Candidate differs from its approved digest.");
    const parsed = readStrictJson(candidate, input.candidatePath);
    if (
      parsed.kind !== "read" ||
      !isRecord(parsed.value) ||
      parsed.value.kind !== input.role
    )
      throw refusal("Candidate has the wrong record role.");
    const next = {
      ...previous.selector,
      records: {
        ...previous.selector.records,
        [input.role]: input.candidateSha256,
      },
    };
    const nextBytes = line(next);
    const nextDigest = sha256(nextBytes);
    const intent = line({
      schemaVersion: 1,
      module: input.module,
      semester: input.semester,
      modulePathSha256: sha256(Buffer.from(target.moduleRoot)),
      role: input.role,
      previousSelectorSha256: input.expectedSelectorSha256,
      nextSelectorSha256: nextDigest,
      candidateSha256: input.candidateSha256,
    });
    const directory = join(target.stateRoot, "module-record-mutations");
    const intentPath = join(directory, `${sha256(intent)}.json`);
    const repeated = previous.selectorSha256 !== input.expectedSelectorSha256;
    if (repeated) {
      if (previous.selectorSha256 !== nextDigest || !apply)
        throw refusal("The selected state differs from the approved selector.");
      const retained = await observeControlFiles(directory, [
        `${sha256(intent)}.json`,
      ]);
      if (!readableSource(retained, `${sha256(intent)}.json`).equals(intent))
        throw refusal("No exact owned mutation intent proves this repeat.");
    }
    const candidates = new Map<string, Buffer>();
    for (const ref of selectedRecordReferences(previous.selector))
      candidates.set(
        ref.kind,
        readableSource(
          await observeControlFiles(target.moduleRoot, [ref.path]),
          ref.path,
        ),
      );
    candidates.set(input.role, candidate);
    validateActivationCandidates(input.module, next, candidates);
    const definition =
      input.role === "definition"
        ? parsed.value.record
        : previous.records.get("definition");
    if (
      !isRecord(definition) ||
      typeof definition.contract_version !== "number" ||
      validateDefinition(
        JSON.stringify(definition),
        input.module,
        input.semester,
        definition.contract_version,
      ).findings.some((x) => x.status !== "pass")
    )
      throw refusal("The resulting Definition fails Module conformance.");
    if (!repeated && input.role === "textbook-register") {
      const before = previous.records.get("textbook-register");
      const after = parsed.value.record;
      if (!isRecord(after) || !Array.isArray(after.extractions))
        throw refusal("Missing extraction history.");
      if (
        before !== undefined &&
        (!Array.isArray(before.extractions) ||
          !line(after.extractions.slice(0, before.extractions.length)).equals(
            line(before.extractions),
          ))
      )
        throw refusal(
          "Ordinary Textbook append must preserve every existing extraction in order.",
        );
    }
    const report = {
      schemaVersion: 1,
      outcome: apply
        ? repeated
          ? "already-selected"
          : "selected"
        : "previewed",
      module: input.module,
      semester: input.semester,
      role: input.role,
      previousSelectorSha256: input.expectedSelectorSha256,
      selectorSha256: nextDigest,
      candidateSha256: input.candidateSha256,
    };
    const check = async (expected = previous.selectorSha256) => {
      const fresh = await configuredRecordTarget(input);
      if (
        fresh.moduleRoot !== target.moduleRoot ||
        fresh.stateRoot !== target.stateRoot ||
        !line(await activationRootIdentity(target.moduleRoot)).equals(
          rootIdentity,
        )
      )
        throw refusal(
          "Configured Module identity changed during record update.",
        );
      const selected = await readMountedRecordSelection(
        target.moduleRoot,
        input.module,
        target.semester,
      );
      if (selected.kind !== "selected" || selected.selectorSha256 !== expected)
        throw refusal("Module selector changed during record update.");
      return selected;
    };
    await check();
    if (!apply) return report;
    if (repeated) {
      await syncDirectory(dirname(join(target.moduleRoot, recordSelectorPath)));
      await check(nextDigest);
      await retainExactFile(
        join(directory, `${sha256(intent)}.receipt.json`),
        line({ ...report, outcome: "selected" }),
      );
      return report;
    }
    await ordinaryDirectory(directory, true);
    await retainExactFile(intentPath, intent);
    const ref = selectedRecordReferences(next).find(
      (x) => x.kind === input.role,
    );
    if (ref === undefined) throw refusal("Missing candidate reference.");
    await ordinaryDirectory(join(target.moduleRoot, ".academic-os"));
    await ordinaryDirectory(
      join(target.moduleRoot, ".academic-os/module-records"),
    );
    await ordinaryDirectory(dirname(join(target.moduleRoot, ref.path)), true);
    await retainExactFile(join(target.moduleRoot, ref.path), candidate);
    await check();
    await replaceMountedFile({
      path: join(target.moduleRoot, recordSelectorPath),
      expectedSha256: input.expectedSelectorSha256,
      contents: nextBytes.toString("utf8"),
      readContents: async () => line((await check()).selector).toString("utf8"),
    });
    await syncDirectory(dirname(join(target.moduleRoot, recordSelectorPath)));
    await check(nextDigest);
    await retainExactFile(
      join(directory, `${sha256(intent)}.receipt.json`),
      line(report),
    );
    return report;
  });
}
async function readCandidate(path: string) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 8 * 1024 * 1024)
      throw refusal(
        "Candidate must be an ordinary singly linked bounded file.",
      );
    return await file.readFile();
  } finally {
    await file.close();
  }
}
