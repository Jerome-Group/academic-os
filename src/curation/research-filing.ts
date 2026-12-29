import { readdir, realpath } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { sha256 } from "../checksum.js";
import { researchProjectControlPaths as paths } from "../conformance/research-project-control-paths.js";
import { registerRecords } from "../conformance/research-project-controls/shared.js";
import type { VerifiedSite } from "../imports/observe.js";
import { type Edition, editionKey } from "../imports/records.js";
import type { Route } from "../imports/targets.js";
import {
  independentFile,
  readSafeFile,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import type { MorningIndex } from "../routine/morning-index.js";
import { checkCopy, ensureCopy } from "./apply.js";
import { excerpt } from "./evidence.js";
import { linkedPage } from "./page.js";
import { finishExchange, type Publisher, replaceText } from "./publication.js";
import { components } from "./records.js";
import { citesEdition, researchDecisions } from "./research.js";

const home = "10 Source Materials/10 Programme and Project/NTULearn";
const rows = (text: string) =>
  registerRecords(text, paths.sourceRegister, "sources");

async function soleReceipt(route: Route, entry: Edition, index: MorningIndex) {
  const folder = join(
    route.course.destination,
    "Source editions",
    entry.sourceIdentity,
  );
  if (!(await optionalLstat(folder))) return;
  if ((await realpath(folder)) !== folder)
    throw new Error("Redirected Research edition directory.");
  const matches = [];
  for (const file of await readdir(folder)) {
    if (!/^[a-f0-9]{64}\.json$/u.test(file)) continue;
    const key = file.slice(0, -5);
    if (await citesEdition(route, entry, key, index)) matches.push(key);
  }
  return matches.length === 1 ? matches[0] : undefined;
}

async function programmeSource(
  route: Route,
  entry: Edition,
  index: MorningIndex,
  source: string,
  state: string,
) {
  if (
    route.kind !== "research-project" ||
    !route.active ||
    route.profile !== "ureca"
  )
    return;
  const extension = extname(entry.relativePath).toLowerCase();
  if (
    ![".md", ".pdf"].includes(extension) ||
    (extension === ".pdf" && entry.kind !== "attachment")
  )
    return;
  const raw = await resolveSafeFile(
    route.course.destination,
    entry.relativePath.split("/"),
    "Research source",
  );
  const heading =
    extension === ".md"
      ? (
          await linkedPage(
            route.course.destination,
            entry,
            "source.md",
            new Map(),
          )
        ).text
      : await excerpt(raw, state, true);
  const title = heading
    .trim()
    .split("\n")[0]
    ?.replace(/^#+\s*/u, "")
    .trim();
  if (
    !title ||
    title.length > 140 ||
    !/^(?:NTU )?URECA\s+(?:programme|program|proposal|poster|orientation|research paper|briefing|submission|guidelines?|deadlines?|handbook|announcement|schedule|workshop|research integrity)\b/iu.test(
      title,
    )
  )
    return;
  if (
    extension === ".md" &&
    /\]\((?!<?https:\/\/)|\]\[|^\s*\[[^\]]+\]:|<[^>]*\b(?:href|src)\s*=/imu.test(
      heading,
    )
  )
    return;
  const receipt = await soleReceipt(route, entry, index);
  if (
    !receipt ||
    source.includes(`Source editions/${entry.sourceIdentity}/${receipt}.json`)
  )
    return;
  const key = editionKey(route.course.siteId, entry);
  const name = title
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} ._()-]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 56);
  const destination = `${home}/${name} [${key.slice(0, 12)}]${extension}`;
  if (rows(source).some((row) => row.local_file === destination)) return;
  return {
    id: `ntulearn-${key}`,
    title,
    authority: "primary",
    role: "programme",
    storage: "project",
    locator:
      "https://ntulearn.ntu.edu.sg/ultra/courses/" +
      route.course.courseId +
      "/outline · " +
      entry.relativePath,
    local_file: destination,
    status: "queued",
    evidence:
      "Issued programme source. SHA-256 " +
      entry.sha256 +
      ". NTULearn/Source editions/" +
      entry.sourceIdentity +
      "/" +
      receipt +
      ".json. Prior register " +
      sha256(source) +
      ".",
  };
}

function append(before: string, additions: object[]) {
  const end = before.lastIndexOf("]");
  const prefix = before.slice(0, end).trimEnd();
  const suffix = before.slice(prefix.length);
  return (
    prefix +
    (rows(before).length ? "," : "") +
    "\n" +
    additions
      .map((row) => JSON.stringify(row, null, 2).replace(/^/gmu, "    "))
      .join(",\n") +
    suffix
  );
}

export async function fileResearch(
  { route, entries }: VerifiedSite,
  index: MorningIndex,
  publisher: Publisher,
  preview: boolean,
  state: string,
) {
  if (route.kind !== "research-project")
    throw new Error("Expected a Research binding.");
  const { root, profile, course } = route;
  const register = await resolveSafeFile(
    root,
    paths.sourceRegister.split("/"),
    "Research register",
  );
  await independentFile(register);
  const read = () =>
    readSafeFile(root, paths.sourceRegister.split("/"), "Research register");
  const text = await read();
  const decisions = researchDecisions(text, course.courseId, profile);
  const pending: string[] = [],
    equivalents: string[] = [],
    placed: string[] = [];
  const additions: NonNullable<Awaited<ReturnType<typeof programmeSource>>>[] =
    [];
  const copies: { entry: Edition; destination: string }[] = [];
  for (const entry of entries) {
    const matches = [];
    for (const row of decisions)
      if (
        row.source === entry.sourceIdentity &&
        (row.digest === entry.sha256 ||
          (row.equivalent && entry.kind === "page")) &&
        (await citesEdition(route, entry, row.receipt, index))
      )
        matches.push(row);
    const first = matches[0];
    if (!first) {
      const row = await programmeSource(route, entry, index, text, state);
      if (!row) {
        pending.push(entry.relativePath);
        continue;
      }
      additions.push(row);
      copies.push({ entry, destination: row.local_file });
    } else if (matches.length > 1) pending.push(entry.relativePath);
    else if (first.digest === entry.sha256) {
      components(first.destination);
      if (route.active && !(await optionalLstat(join(root, first.destination))))
        copies.push({ entry, destination: first.destination });
      else await checkCopy(root, first.destination, entry, index);
    } else {
      const registered = decisions.find(
        (d) =>
          !d.equivalent &&
          d.source === first.source &&
          d.destination === first.destination &&
          d.digest === first.digest,
      );
      if (!registered)
        throw new Error(
          "The equivalent edition needs its original Research receipt.",
        );
      const local = await readSafeFile(
        root,
        first.destination.split("/"),
        "Registered Research copy",
      );
      const reference = {
        ...entry,
        version: first.digest,
        sha256: first.digest,
        bytes: Buffer.byteLength(local),
      };
      if (
        sha256(local) !== first.digest ||
        !(await citesEdition(route, reference, registered.receipt, index))
      )
        throw new Error(
          "Verify the original Research page and receipt before accepting its equivalent.",
        );
      await checkCopy(root, first.destination, reference, index);
      equivalents.push(entry.relativePath);
    }
  }
  const after = additions.length ? append(text, additions) : text;
  researchDecisions(after, course.courseId, profile);
  if (new Set(copies.map((c) => c.destination)).size !== copies.length)
    throw new Error("Repeated Research destination.");
  for (const { entry, destination } of copies) {
    components(destination);
    const target = join(root, destination);
    if ((await realpath(dirname(target))) !== dirname(target))
      throw new Error("Use the original Research source folder.");
    if (await optionalLstat(target))
      await checkCopy(root, destination, entry, index);
    else {
      placed.push(destination);
      if (!preview) {
        if ((await read()) !== text)
          throw new Error("Research register changed before filing.");
        await ensureCopy(publisher, route, entry, destination);
        await checkCopy(root, destination, entry, index);
      }
    }
  }
  await route.confirm();
  if ((await read()) !== text)
    throw new Error("Research register changed during filing.");
  const resumed =
    after === text &&
    (await finishExchange(
      register,
      text,
      (old) => {
        const appended = rows(text).slice(rows(old).length);
        return (
          appended.length > 0 &&
          appended.every(
            (row) =>
              typeof row.evidence === "string" &&
              row.evidence.endsWith(`Prior register ${sha256(old)}.`),
          ) &&
          append(old, appended) === text
        );
      },
      preview,
    ));
  if (after !== text && !preview) {
    await replaceText(publisher, register, text, after);
    if ((await read()) !== after)
      throw new Error("Verify Research register publication and retry.");
  }
  return {
    target: route.target,
    verified: entries.length - pending.length,
    pending,
    equivalents,
    placed,
    recorded: additions.length,
    resumed,
  };
}
