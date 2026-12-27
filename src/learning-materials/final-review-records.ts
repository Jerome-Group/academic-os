import { lstat, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import {
  groupNumberedRecords,
  type NumberedRecord,
  numberedRecordId,
  type PaperBinding,
  readRecordHeader,
  recordIdentity,
  recordNumberKey,
  replacementNumbers,
  resolveRecordReplacement,
} from "../contract/numbered-record.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { OperationalError } from "../operational-error.js";

export interface FinalReviewRecord {
  path: string;
  taskId?: string;
}

const records = ["70 Learning", "40 Past Papers", "records"];

export async function readFinalReviewRecords(
  root: string,
  questions: string,
  papers: readonly PaperBinding[],
): Promise<FinalReviewRecord[]> {
  let directory = root;
  for (const component of records) {
    directory = join(directory, component);
    const metadata = await lstat(directory).catch((error: unknown) => {
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return undefined;
      throw error;
    });
    if (metadata === undefined) return [];
    if (!metadata.isDirectory())
      throw new OperationalError(
        "invalid-target",
        `Past-paper records require an ordinary directory at ${component}.`,
      );
  }
  if ((await realpath(directory)) !== directory)
    throw new OperationalError(
      "invalid-target",
      "Past-paper records must be inside the Module.",
    );
  const entries: (NumberedRecord & {
    review?: FinalReviewRecord;
    supersedes: string[] | undefined;
  })[] = [];
  for (const name of await readdir(directory)) {
    const prefix = numberedRecordId(name);
    if (prefix === undefined) continue;
    const components = [...records, name];
    const path = components.join("/");
    const text = await readSafeFile(root, components, "Past-paper record");
    const fields = readRecordHeader(text)?.fields ?? {};
    const identity = recordIdentity(fields, true, papers);
    const taskId = fields.task_id;
    entries.push({
      number: recordNumberKey(prefix),
      path,
      sha256: sha256(text),
      identity,
      supersedes: replacementNumbers(fields.supersedes),
      ...(identity.mode === "final-review" &&
        fields.kind === "session" &&
        fields.status === "complete" &&
        identity.questions === questions && {
          review: {
            path,
            ...(typeof taskId === "string" && taskId !== "" && { taskId }),
          },
        }),
    });
  }
  const groups = groupNumberedRecords(entries);
  const recordsByIdentity = [...groups.values()].flat();
  const superseded = new Set<string>();
  const refuse = () =>
    new OperationalError(
      "ambiguous-target",
      "Check which past-paper record the numeric replacement refers to before using Review or Task evidence.",
    );
  const relevant = ({ identity }: NumberedRecord) =>
    identity.questions === questions;
  for (const entry of recordsByIdentity) {
    if (!entry.supersedes && relevant(entry)) throw refuse();
    for (const number of entry.supersedes ?? []) {
      const candidates = groups.get(number) ?? [];
      const resolution = resolveRecordReplacement(entry.identity, candidates);
      if ("unrelated" in resolution) continue;
      if (
        "unresolved" in resolution ||
        BigInt(number) >= BigInt(entry.number)
      ) {
        const possible =
          "unresolved" in resolution ? resolution.unresolved : candidates;
        if (relevant(entry) || possible.some(relevant)) throw refuse();
        continue;
      }
      superseded.add(resolution.predecessor.path);
    }
  }
  return recordsByIdentity.flatMap(({ path, review }) =>
    review && !superseded.has(path) ? [review] : [],
  );
}
