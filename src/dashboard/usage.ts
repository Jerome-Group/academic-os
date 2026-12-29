import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import type { AcademicConfig } from "../config/index.js";
import { defaults, ledger, monday } from "../curation/reader.js";
import { digest } from "../imports/records.js";
import { count, receipt, stamp } from "./observation.js";

const observed = z.object({
  input_tokens: count,
  output_tokens: count,
  cached_input_tokens: count.optional(),
  reasoning_output_tokens: count.optional(),
});
const mediaAttempt = z.object({
  scope: z.enum(["weekly", "manual", "notes"]),
  startedAt: stamp,
  retry: z.boolean(),
  reservedTokens: count,
  state: z.enum(["pending", "failed", "accepted"]),
  usage: observed.nullable(),
});
const mediaLedger = z.object({
  schemaVersion: z.literal(1),
  producer: z.literal("ntulearn"),
  kind: z.literal("media"),
  week: z.iso.date(),
  limits: z.object({ weekCalls: count, weekTokens: count }),
  attempts: z.array(z.unknown()).max(1000),
  attemptsSha256: digest,
  summary: z.unknown(),
});
type Attempt = {
  startedAt: string;
  retry: boolean;
  reservedTokens: number;
  failed: boolean;
  usage: z.infer<typeof observed> | null;
};
function sum(items: Attempt[], now: Date) {
  if (
    items.some(
      (t) =>
        monday(new Date(t.startedAt)) !== monday(now) ||
        t.startedAt > now.toISOString(),
    )
  )
    throw new Error("Check usage dates.");
  const known = items.flatMap((t) => (t.usage ? [t.usage] : []));
  const subset = (key: "cached_input_tokens" | "reasoning_output_tokens") =>
    known.every((u) => u[key] !== undefined)
      ? known.reduce((n, u) => n + (u[key] ?? 0), 0)
      : null;
  return {
    calls: items.length,
    unknown: items.length - known.length,
    failures: items.filter((t) => t.failed).length,
    retries: items.filter((t) => t.retry).length,
    input: known.reduce((n, u) => n + u.input_tokens, 0),
    output: known.reduce((n, u) => n + u.output_tokens, 0),
    cachedInput: subset("cached_input_tokens"),
    reasoning: subset("reasoning_output_tokens"),
    reservedTokens: items.reduce(
      (n, t) => n + (t.usage ? 0 : t.reservedTokens),
      0,
    ),
  };
}
export type Usage =
  | { label: string; status: "absent" | "invalid" }
  | {
      label: string;
      status: "observed";
      summary: ReturnType<typeof sum>;
      weekCalls: number;
      weekTokens: number;
      notes: number | null;
    };
export async function usage(
  kind: "filing" | "media",
  config: AcademicConfig,
  now: Date,
): Promise<Usage> {
  const week = monday(now);
  const label = kind === "filing" ? "Filing" : "Media";
  try {
    if (kind === "filing") {
      const { data, digest: hash } = await receipt(
        join(config.stateRoot, "filing", "filing-reader.json"),
        z.strictObject({ data: ledger, digest }),
        8 * 1024 * 1024,
      );
      if (hash !== sha256(JSON.stringify(data)) || data.week > week)
        return { label, status: "invalid" };
      if (data.week !== week) return { label, status: "absent" };
      const limit = config.ntulearn?.filingBudget ?? defaults;
      const summary = sum(
        data.attempts.map((t) => ({
          ...t,
          failed: t.status === "failed" || t.status === "overrun",
          reservedTokens: t.charged,
        })),
        now,
      );
      return {
        label,
        status: "observed",
        summary,
        weekCalls: limit.weeklyCalls,
        weekTokens: limit.weeklyTokens,
        notes: null,
      };
    }
    const path = config.ntulearn?.schedulePath;
    if (!path) return { label, status: "absent" };
    const file = await receipt(
      join(dirname(path), "media-usage", `${week}.json`),
      mediaLedger,
      8 * 1024 * 1024,
    );
    if (
      file.week !== week ||
      file.attemptsSha256 !== sha256(JSON.stringify(file.attempts))
    )
      return { label, status: "invalid" };
    const items = file.attempts.map((t) => mediaAttempt.parse(t));
    const summary = sum(
      items.map((t) => ({ ...t, failed: t.state === "failed" })),
      now,
    );
    if (
      !isDeepStrictEqual(file.summary, summary) ||
      items.some((t) => t.state === "accepted" && !t.usage)
    )
      return { label, status: "invalid" };
    return {
      label,
      status: "observed",
      summary,
      ...file.limits,
      notes: items.filter((t) => t.scope === "notes").length,
    };
  } catch (e) {
    return {
      label,
      status:
        e instanceof Error && "code" in e && e.code === "ENOENT"
          ? "absent"
          : "invalid",
    };
  }
}
