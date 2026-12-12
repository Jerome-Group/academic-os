import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, open, realpath, unlink } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { z } from "zod";
import { resolveStateRoot, type AcademicConfig } from "../config/index.js";
import { writtenControlPaths as paths } from "../conformance/control-paths.js";
import {
  observeImports,
  verifyBytes,
  type VerifiedSite,
} from "../imports/observe.js";
import { decode, editionKey, type Edition } from "../imports/records.js";
import type { Route } from "../imports/targets.js";
import {
  readNoFollow,
  readSafeFile,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { withMorningIndex } from "../routine/morning-index.js";
import { checkDestination, components } from "./records.js";
import { reviewSites } from "./review.js";

const decision = z
  .strictObject({
    target: z.string().min(1),
    edition: z.string().regex(/^[0-9a-f]{64}$/u),
    evidence: z.string().trim().min(1).max(1024),
    decision: z.enum(["source-only", "curated"]),
    destination: z.string().min(1).max(2048).optional(),
  })
  .refine((d) => (d.decision === "curated") === (d.destination !== undefined));
type Decision = z.infer<typeof decision>;

function selection(verified: VerifiedSite[], input: Decision) {
  for (const { route, entries, attemptId } of verified) {
    if (route.target !== input.target || route.kind !== "module") continue;
    const entry = entries.find(
      (e) => editionKey(route.course.siteId, e) === input.edition,
    );
    if (entry) return { route, entry, attemptId };
  }
  throw new Error(
    "No current verified Module edition matches this decision. Run imports curate again.",
  );
}

async function ensureCopy(route: Route, entry: Edition, destination: string) {
  const { root } = route;
  const target = join(root, destination);
  const parent = dirname(target);
  if ((await realpath(parent)) !== parent)
    throw new Error("Use an existing ordinary academic folder.");
  const verify = () =>
    verifyBytes(root, { ...entry, relativePath: destination });
  const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (existing) {
    await verify().catch(() => {
      throw new Error(
        "Destination occupied by a different or unreadable file. Preserve it and choose another name.",
      );
    });
    return;
  }
  const temporary = join(dirname(destination), `.curation-${randomUUID()}`);
  const stage = join(root, temporary);
  const source = await resolveSafeFile(
    route.course.destination,
    entry.relativePath.split("/"),
    "Source",
  );
  const file = await open(stage, "wx", 0o600);
  try {
    const original = await open(
      source,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      if (!(await original.stat()).isFile())
        throw new Error("Expected an ordinary attachment.");
      await file.writeFile(original.createReadStream({ autoClose: false }));
      await file.sync();
    } finally {
      await original.close();
    }
    await verifyBytes(root, { ...entry, relativePath: temporary });
    // A hard link takes an unused name atomically. An occupied name never changes.
    await link(stage, target);
    await verify();
  } finally {
    const opened = await file.stat({ bigint: true });
    await file.close();
    const present = await lstat(stage, { bigint: true });
    if (present.dev === opened.dev && present.ino === opened.ino)
      await unlink(stage);
  }
}

async function appendIfUnchanged(path: string, before: string, event: string) {
  const line = `${(before && !before.endsWith("\n") ? "\n" : "") + event}\n`;
  const expected = before + line;
  moduleDecisions(expected);
  const file = await open(
    path,
    constants.O_RDWR |
      constants.O_APPEND |
      constants.O_NOFOLLOW |
      constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      (await file.readFile("utf8")) !== before
    )
      throw new Error("Curation Register changed. Review it before retrying.");
    const written = await file.write(line);
    await file.sync();
    if (
      written.bytesWritten !== Buffer.byteLength(line) ||
      (await readNoFollow(path)) !== expected
    )
      throw new Error(
        "Curation Register readback failed. Inspect the last line before retrying.",
      );
  } finally {
    await file.close();
  }
}

export async function curate(
  config: AcademicConfig,
  now: Date,
  apply?: string,
) {
  if (!apply) {
    const { report, verified } = await observeImports(config, now);
    const { sites, gaps } = await reviewSites(verified);
    return { sites, gaps: [...report.gaps, ...gaps] };
  }
  const input = decode(
    await readNoFollow(apply, 16384),
    decision,
    "edition decision",
  );
  return withMorningIndex(
    await resolveStateRoot(config),
    now,
    false,
    async (index) => {
      const current = async () =>
        selection(
          (await observeImports(config, now, { index, compare: false }))
            .verified,
          input,
        );
      const { route, entry, attemptId } = await current();
      const { root, target, course } = route;
      const register = await resolveSafeFile(
        root,
        paths.curationRegister.split("/"),
        "Curation Register",
      );
      const before = await readNoFollow(register);
      const prior = moduleDecisions(before).find(
        (d) => d.key === input.edition,
      );
      const definition = () =>
        readSafeFile(root, paths.definition.split("/"), "Module Definition");
      const approved = await definition();
      const destination = input.destination;
      if (prior && prior.destination !== destination)
        throw new Error("This edition already has a different decision.");
      await verifyBytes(course.destination, entry);
      if (destination) {
        const code = target.split("/")[1];
        if (
          !code ||
          entry.kind !== "attachment" ||
          extname(entry.relativePath).toLowerCase() !== extname(destination)
        )
          throw new Error(
            "Only an attachment with a matching extension can be placed.",
          );
        checkDestination(destination, code, approved);
        if (prior)
          await verifyBytes(root, { ...entry, relativePath: destination });
        else await ensureCopy(route, entry, destination);
      }
      if (prior)
        return { outcome: "unchanged", edition: input.edition, gaps: [] };
      const next = await current();
      if (
        (await definition()) !== approved ||
        next.route.root !== root ||
        next.attemptId !== attemptId ||
        next.route.destination !== route.destination ||
        next.entry.relativePath !== entry.relativePath ||
        (await resolveSafeFile(
          root,
          components(paths.curationRegister),
          "Curation Register",
        )) !== register
      )
        throw new Error(
          "Import changed before recording. Inspect any placed copy and retry.",
        );
      if (destination)
        await verifyBytes(root, { ...entry, relativePath: destination });
      await appendIfUnchanged(
        register,
        before,
        JSON.stringify({
          schema_version: 3,
          source_id: `ntulearn:edition:${input.edition}`,
          site_id: course.siteId,
          source_identity: entry.sourceIdentity,
          version: entry.version,
          attempt_id: attemptId,
          integration: "ntulearn",
          role: entry.kind,
          source_path: entry.relativePath,
          checksum: `sha256:${entry.sha256}`,
          decision: input.decision,
          destination,
          evidence: input.evidence,
          timestamp: now.toISOString(),
        }),
      );
      return { outcome: "recorded", edition: input.edition, gaps: [] };
    },
  );
}
