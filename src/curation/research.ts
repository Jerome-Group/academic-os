import type { ResearchProjectProfile } from "../conformance/research-types.js";
import { sha256 } from "../checksum.js";
import {
  sourcePlacementIssue,
  validateResearchProjectSourceRegister,
} from "../conformance/research-project-controls/sources.js";
import { registerRecords } from "../conformance/research-project-controls/shared.js";
import { researchProjectControlPaths as paths } from "../conformance/research-project-control-paths.js";
import { isRecord } from "../conformance/value-shape.js";
import { readStrictJson } from "../controls/strict-json.js";
import type { Edition } from "../imports/records.js";
import type { Route } from "../imports/targets.js";
import { readNoFollow, resolveSafeFile } from "../mounted/read-safe-file.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";

export function researchDecisions(
  text: string,
  courseId: string,
  profile: ResearchProjectProfile,
) {
  const finding = validateResearchProjectSourceRegister(text);
  if (finding.status !== "pass") throw new Error(finding.evidence);
  const evidence = [];
  const url = `https://ntulearn.ntu.edu.sg/ultra/courses/${courseId}/outline`;
  for (const row of registerRecords(text, paths.sourceRegister, "sources")) {
    if (
      typeof row.locator !== "string" ||
      !(row.locator === url || row.locator.startsWith(`${url} `)) ||
      typeof row.evidence !== "string" ||
      typeof row.local_file !== "string"
    )
      continue;
    const digest = /\bSHA-256 ([0-9a-f]{64})\b/u.exec(row.evidence)?.[1];
    if (!digest) continue;
    const issue = sourcePlacementIssue(row, row.local_file, profile);
    if (issue) throw new Error(`Research source ${issue}`);
    for (const m of row.evidence.matchAll(
      /(Reviewed equivalent receipt )?NTULearn\/Source editions\/([a-f0-9]{64})\/([a-f0-9]{64})\.json\b/gu,
    )) {
      if (m[2] && m[3])
        evidence.push({
          source: m[2],
          receipt: m[3],
          equivalent: !!m[1],
          destination: row.local_file,
          digest,
        });
    }
  }
  return evidence;
}

export async function citesEdition(
  route: Route,
  entry: Edition,
  receiptDigest: string,
  index?: MorningIndex,
) {
  const root = route.course.destination;
  const path = `Source editions/${entry.sourceIdentity}/${receiptDigest}.json`;
  const read = async () => {
    const raw = await readNoFollow(
      await resolveSafeFile(root, path.split("/"), "Source evidence"),
      65536,
    );
    const record = readStrictJson(Buffer.from(raw), "edition receipt");
    if (
      sha256(raw) !== receiptDigest ||
      record.kind !== "read" ||
      !isRecord(record.value) ||
      record.value.sourceIdentity !== entry.sourceIdentity
    )
      throw new Error("Research source cites an invalid importer receipt.");
    const edition = record.value;
    const matches =
      edition.kind === entry.kind &&
      edition.sha256 === entry.sha256 &&
      edition.bytes === entry.bytes &&
      (edition.version === null && edition.kind === "attachment"
        ? edition.sha256
        : edition.version) === entry.version;
    return { digest: receiptDigest, value: matches };
  };
  return (
    index
      ? await index.observe(
          `citation/1/${root}/${path}/${entry.sha256}/${entry.version}/${entry.kind}/${entry.bytes}`,
          () => fileStamp(root, path),
          read,
        )
      : await read()
  ).value;
}
