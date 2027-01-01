import { join } from "node:path";
import { z } from "zod";
import { count, hour, observation, receipt, unknown } from "./observation.js";

const sync = z.object({
  schemaVersion: z.literal(1),
  finishedAt: z.iso.datetime({ offset: true }),
  outcome: z.enum(["completed", "partial", "failed"]),
  sources: z
    .array(
      z.object({
        profile: z.string(),
        source: z.enum(["codex", "t3"]),
        outcome: z.enum(["completed", "failed"]),
        added: count.optional(),
        updated: count.optional(),
        indexed: count.optional(),
        legacyMessages: count.optional(),
        omittedMessages: count.optional(),
        injected: count.optional(),
        stoppedMessages: count.optional(),
        incompleteMessages: count.optional(),
        unindexedRolloutIds: count.optional(),
        unsupportedFiles: count.optional(),
        unsafeFiles: count.optional(),
      }),
    )
    .max(64),
});
export async function historyStatus(
  root: string,
  now: Date,
  installed: boolean,
) {
  try {
    const result = await receipt(
      join(root, "history-sync-status.json"),
      sync,
      65536,
    );
    const at = new Date(result.finishedAt);
    if (at > now || !result.sources.length)
      return unknown("Check the private history collector.");
    const failed = result.sources
      .filter((s) => s.outcome === "failed")
      .map((s) => {
        const device = /^(mini|studio|pro)(\.(other|t3))?$/u.test(s.profile)
          ? s.profile.replace(".t3", "")
          : "device";
        return `${device} · ${s.source === "t3" ? "T3" : "Codex"}`;
      });
    const complete = result.outcome === "completed" && !failed.length;
    const omitted = result.sources.reduce(
      (n, s) =>
        n +
        (s.legacyMessages ?? 0) +
        (s.omittedMessages ?? 0) +
        (s.unindexedRolloutIds ?? 0) +
        (s.unsupportedFiles ?? 0) +
        (s.unsafeFiles ?? 0),
      0,
    );
    const pending = result.sources.reduce(
      (n, s) => n + (s.incompleteMessages ?? 0),
      0,
    );
    const excluded = result.sources.reduce(
      (n, s) => n + (s.injected ?? 0) + (s.stoppedMessages ?? 0),
      0,
    );
    const state = !complete
      ? "failed"
      : now.getTime() - at.getTime() > 169 * hour
        ? "overdue"
        : omitted
          ? "review"
          : "current";
    const total = result.sources.reduce(
      (n, s) => n + (s.added ?? 0) + (s.updated ?? 0),
      0,
    );
    return observation(
      state,
      at.toISOString(),
      complete ? at.toISOString() : null,
      `${result.sources.length - failed.length}/${result.sources.length} sources · ${total} new or updated chats.${omitted ? ` ${omitted} omitted or legacy items. Check source coverage.` : ""}${excluded ? ` ${excluded} automatic context or stopped messages excluded.` : ""}${pending ? ` ${pending} unfinished messages skipped.` : ""}${failed.length ? ` Unavailable: ${failed.join(", ")}.` : ""}${state === "overdue" ? " Check the Thursday collector." : ""}`,
    );
  } catch (error) {
    if (
      !installed &&
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    )
      return null;
    return unknown("Check the weekly chat import receipt on the Mini.");
  }
}
