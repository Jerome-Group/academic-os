import { join } from "node:path";
import { z } from "zod";
import type { LocalConfig } from "../config/index.js";
import { withPublisher } from "../curation/publication.js";
import { decode, digest } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { readNoFollow } from "../mounted/read-safe-file.js";
import { resolvePrivateRoots } from "../mounted/resolve-private-roots.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { withMorningIndex } from "../routine/morning-index.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import { checkShelf, type Edition, latest } from "./catalog.js";
import { type Filing, filePapers, type PapersOwner } from "./file.js";
import { refresh } from "./mirror.js";

export const quarterlyMonths = [3, 6, 9, 12];
export function nextRefresh(now: Date) {
  for (const year of [now.getUTCFullYear(), now.getUTCFullYear() + 1])
    for (const month of quarterlyMonths) {
      const next = new Date(Date.UTC(year, month - 1, 1, 2, 15));
      if (next > now) return next.toISOString();
    }
  throw new Error("Check the system clock.");
}

const count = z.int().nonnegative();
const summary = z.strictObject({
  digest,
  edition: count,
  papers: count,
  bytes: count,
});
export const paperStatus = z.strictObject({
  schemaVersion: z.literal(1),
  checkedAt: z.iso.datetime(),
  lastSuccess: z.iso.datetime().nullable(),
  nextRefresh: z.iso.datetime(),
  outcome: z.enum(["ready", "attention", "failed"]),
  mirror: summary.nullable(),
  transferred: count,
  bytesTransferred: count,
  elapsedMs: count,
  targets: z.array(
    z.strictObject({
      target: z.string(),
      added: count,
      held: count,
      failed: z.boolean(),
    }),
  ),
});
function describe(current: Edition | undefined) {
  return current
    ? {
        digest: current.digest,
        edition: current.number,
        papers: current.index.papers.length,
        bytes: current.index.papers.reduce((n, row) => n + row.bytes, 0),
      }
    : null;
}
export async function readStatus(
  state: string,
  name: "status" | "filing" = "status",
) {
  const path = join(state, "papers", `${name}.json`);
  return (await optionalLstat(path))
    ? decode(await readNoFollow(path, 256 * 1024), paperStatus, "paper status")
    : null;
}
export async function runPapers(
  owner: PapersOwner,
  action: "status" | "refresh" | "file",
  apply = false,
  mirrorOnly = false,
  only?: LocalConfig,
) {
  const start = performance.now();
  const { stateRoot: state, driveMount: drive } =
    await resolvePrivateRoots(owner);
  const config = owner.papers;
  if (!config) throw new Error("Configure a private paper mirror.");
  if (action === "status") {
    await checkShelf(config, drive, state);
    return {
      schemaVersion: 1,
      mirror: describe(await latest(config)),
      refresh: await readStatus(state),
      filing: await readStatus(state, "filing"),
    };
  }
  return withMorningIndex(
    state,
    new Date(),
    false,
    async (_, directory) =>
      withPublisher(directory, async (publish) => {
        let stats: Awaited<ReturnType<typeof refresh>>["stats"] | undefined;
        let targets: Filing[] = [];
        let current: Edition | undefined;
        let error: string | undefined;
        let verified = false;
        const progress = { transferred: 0, bytesTransferred: 0 };
        try {
          const device = await checkShelf(config, drive, state);
          current = await latest(config);
          if (action === "refresh") {
            ({ current, stats } = await refresh(
              config,
              current,
              device,
              publish,
              apply,
              progress,
            ));
            verified = apply;
          }
          if (
            action === "file" ||
            (action === "refresh" && apply && !mirrorOnly)
          ) {
            if (!current)
              throw new Error(
                "No verified local edition. Refresh the mirror first.",
              );
            targets = await filePapers(owner, state, current, apply, only);
          }
        } catch (e) {
          error = reason(e);
        }
        const outcome = error
          ? "failed"
          : targets.some((t) => t.error || t.held.length)
            ? "attention"
            : "ready";
        const now = new Date();
        const result = {
          schemaVersion: 1 as const,
          checkedAt: now.toISOString(),
          outcome,
          mirror: describe(current),
          nextRefresh: nextRefresh(now),
          elapsedMs: Math.round(performance.now() - start),
        };
        if (apply) {
          const save = async (name: "status" | "filing", success: boolean) => {
            const lastSuccess = success
              ? result.checkedAt
              : ((await readStatus(state, name))?.lastSuccess ?? null);
            const status = paperStatus.parse({
              ...result,
              lastSuccess,
              ...progress,
              targets: targets.map((t) => ({
                target: t.target,
                added: t.additions.length,
                held: t.held.length,
                failed: !!t.error,
              })),
            });
            const path = join(directory, `${name}.json`);
            await writeFileAtomically(path, JSON.stringify(status), 0o600);
            if ((await readNoFollow(path)) !== JSON.stringify(status))
              throw new Error("Check the saved paper receipt.");
          };
          if (action === "refresh") await save("status", verified);
          if (!only && (action === "file" || targets.length))
            await save("filing", outcome === "ready");
        }
        return {
          ...result,
          action,
          apply,
          stats: stats ?? progress,
          targets,
          error,
          modelCalls: 0,
        };
      }),
    "papers",
  );
}
