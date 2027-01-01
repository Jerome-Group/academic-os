import { constants } from "node:buffer";
import { opendir, realpath } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import type { AcademicConfig } from "../config/index.js";
import { filingHistory, ledger, monday } from "../curation/reader.js";
import { digest } from "../imports/records.js";
import { count, hour, receipt, stamp } from "./observation.js";
import { estimatedUsd, modelLabel, priceDate, type Tokens } from "./pricing.js";

const observed = z.object({
  input_tokens: count,
  output_tokens: count,
  cached_input_tokens: count.optional(),
  cache_write_input_tokens: count.optional(),
  reasoning_output_tokens: count.optional(),
});
const mediaAttempt = z.object({
  scope: z.enum(["weekly", "manual", "notes"]),
  elapsedMs: count.nullable().optional(),
  startedAt: stamp,
  retry: z.boolean(),
  model: z.string().optional(),
  reservedTokens: count,
  state: z.enum(["pending", "failed", "accepted"]),
  usage: observed.nullable(),
});
const mediaLedger = z.object({
  schemaVersion: z.literal(1),
  producer: z.literal("ntulearn"),
  kind: z.literal("media"),
  week: z.iso.date(),
  limits: z.object({ weekCalls: count, weekTokens: count }).nullable(),
  attempts: z.array(z.unknown()),
  attemptsSha256: digest,
  summary: z.unknown(),
});
const priorMedia = z.strictObject({
  schemaVersion: z.literal(1),
  kind: z.literal("prior-media"),
  before: z.iso.date(),
  rows: z
    .array(
      z.strictObject({
        key: digest,
        recordedAt: stamp,
        model: z.string(),
        elapsedMs: count,
        usage: observed,
      }),
    )
    .max(10000),
  digest,
});
type Attempt = {
  elapsedMs?: number | null | undefined;
  startedAt: string;
  model?: string | undefined;
  retry: boolean;
  reservedTokens: number;
  success?: boolean;
  failed: boolean;
  usage: Tokens | null;
  scope?: string;
};
const day = (date: Date) =>
  new Date(date.getTime() + 8 * hour).toISOString().slice(0, 10);
const limit = constants.MAX_STRING_LENGTH;
function validate(items: Attempt[], now: Date, week?: string) {
  for (const { startedAt, usage } of items) {
    const date = new Date(startedAt);
    if (date > now || (week && week !== monday(date)))
      throw new Error("Check usage dates.");
    if (
      usage &&
      ((usage.cached_input_tokens ?? 0) +
        (usage.cache_write_input_tokens ?? 0) >
        usage.input_tokens ||
        (usage.reasoning_output_tokens ?? 0) > usage.output_tokens ||
        usage.input_tokens + usage.output_tokens > 1_000_000_000)
    )
      throw new Error("Check token counts.");
  }
}
function sum(items: Attempt[]) {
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
      notes: number | null;
    };
function absent(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
async function names(directory: string, pattern: RegExp) {
  const result: string[] = [];
  try {
    if ((await realpath(directory)) !== directory)
      throw new Error("Check usage directory.");
    for await (const item of await opendir(directory)) {
      if (!pattern.test(item.name)) continue;
      if (result.length === 1040)
        throw new Error("Check retained ledger count.");
      result.push(item.name);
    }
  } catch (error) {
    if (!absent(error)) throw error;
  }
  return result.sort();
}
async function filingWeek(file: string, archived: boolean, now: Date) {
  const { data, digest: hash } = await receipt(
    file,
    z.strictObject({ data: archived ? filingHistory : ledger, digest }),
    limit,
  );
  if (hash !== sha256(JSON.stringify(data)) || data.week > monday(now))
    throw new Error("Check filing history.");
  const attempts = data.attempts.map((t) => ({
    startedAt: t.startedAt,
    model: t.model,
    usage: t.usage,
    retry: t.retry,
    elapsedMs: t.elapsedMs,
    success: t.status === "complete",
    failed: t.status === "failed" || t.status === "overrun",
    reservedTokens: t.charged,
  }));
  validate(attempts, now, data.week);
  return { week: data.week, attempts };
}
async function mediaWeek(file: string, week: string, now: Date) {
  const data = await receipt(file, mediaLedger, limit);
  if (
    data.week !== week ||
    data.attemptsSha256 !== sha256(JSON.stringify(data.attempts))
  )
    throw new Error("Check media history.");
  const attempts = data.attempts.map((v) => {
    const t = mediaAttempt.parse(v);
    if (t.state === "accepted" && !t.usage) throw new Error("Missing usage.");
    return {
      ...t,
      success: t.state === "accepted",
      failed: t.state === "failed",
    };
  });
  validate(attempts, now, week);
  if (!isDeepStrictEqual(data.summary, sum(attempts)))
    throw new Error("Check media totals.");
  return { attempts };
}

async function history(
  kind: "filing" | "media",
  config: AcademicConfig,
  now: Date,
) {
  const week = monday(now);
  const label = kind === "filing" ? "Filing" : "Media";
  let current: Usage = { label, status: "absent" };
  const rows: Attempt[] = [];
  let partial = false;
  const take = (items: Attempt[]) => {
    if (rows.length + items.length > 50000)
      throw new Error("Check retained attempt count.");
    rows.push(...items);
  };
  const path = config.ntulearn?.schedulePath;
  const folder =
    kind === "filing"
      ? join(config.stateRoot, "filing")
      : path
        ? join(dirname(path), "media-usage")
        : null;
  if (folder) {
    let live: Awaited<ReturnType<typeof filingWeek>> | undefined;
    try {
      if (kind === "filing") {
        live = await filingWeek(join(folder, "filing-reader.json"), false, now);
        take(live.attempts);
        if (live.week === week) {
          current = {
            label,
            status: "observed",
            summary: sum(live.attempts),
            notes: null,
          };
        }
      } else {
        const { attempts } = await mediaWeek(
          join(folder, `${week}.json`),
          week,
          now,
        );
        take(attempts);
        current = {
          label,
          status: "observed",
          summary: sum(attempts),
          notes: attempts.filter((t) => t.scope === "notes").length,
        };
      }
    } catch (error) {
      if (!absent(error)) current = { label, status: "invalid" };
    }
    const prefix = kind === "filing" ? "filing-week-" : "";
    try {
      const files = await names(
        folder,
        kind === "filing"
          ? /^filing-week-\d{4}-\d\d-\d\d\.json$/u
          : /^\d{4}-\d\d-\d\d\.json$/u,
      );
      for (const file of files) {
        const date = file.slice(prefix.length, -5);
        if (kind === "media" && date === week) continue;
        try {
          if (date >= week || !z.iso.date().safeParse(date).success)
            throw new Error("Check archived dates.");
          if (kind === "media")
            take((await mediaWeek(join(folder, file), date, now)).attempts);
          else {
            const prior = await filingWeek(join(folder, file), true, now);
            if (prior.week !== date) throw new Error("Wrong filing week.");
            if (live?.week === date) {
              if (!isDeepStrictEqual(live.attempts, prior.attempts))
                partial = true;
            } else take(prior.attempts);
          }
        } catch {
          partial = true;
        }
      }
    } catch {
      partial = true;
    }
  }
  if (kind === "media") {
    try {
      const prior = await receipt(
        join(config.stateRoot, "filing", "prior-media.json"),
        priorMedia,
        8 * 1024 * 1024,
      );
      if (
        prior.digest !== sha256(JSON.stringify(prior.rows)) ||
        new Set(prior.rows.map((r) => r.key)).size !== prior.rows.length ||
        prior.before > day(now) ||
        prior.rows.some((t) => day(new Date(t.recordedAt)) >= prior.before) ||
        rows.some((t) => day(new Date(t.startedAt)) < prior.before)
      )
        throw new Error("Check historical media coverage.");
      const older = prior.rows.map((r) => ({
        startedAt: r.recordedAt,
        model: r.model,
        usage: r.usage,
        scope: "prior",
        elapsedMs: r.elapsedMs,
        reservedTokens: 0,
        failed: false,
        retry: false,
      }));
      validate(older, now);
      take(older);
    } catch (error) {
      if (!absent(error)) partial = true;
    }
  }
  return { current, rows, partial };
}
function stats(rows: Attempt[]) {
  let amount = 0,
    priced = 0,
    assumed = 0;
  for (const row of rows) {
    const u = row.usage;
    if (!u) continue;
    const cost = estimatedUsd(row.model, u);
    if (cost === null) continue;
    if (
      u.cached_input_tokens === undefined ||
      u.cache_write_input_tokens === undefined
    )
      assumed++;
    amount += cost;
    priced++;
  }
  const times = rows.flatMap((r) => (r.elapsedMs == null ? [] : [r.elapsedMs]));
  times.sort((a, b) => a - b);
  const summary = sum(rows);
  const measured = summary.calls - summary.unknown;
  return {
    ...summary,
    successes: rows.filter((r) => r.success).length,
    priced,
    assumed,
    estimatedUsd: priced ? Number(amount.toFixed(9)) : null,
    timed: times.length,
    medianMs: times.length
      ? ((times[Math.floor((times.length - 1) / 2)] ?? 0) +
          (times[Math.floor(times.length / 2)] ?? 0)) /
        2
      : null,
    p95Ms: times[Math.ceil(times.length * 0.95) - 1] ?? null,
    meanMs: times.length
      ? Math.round(times.reduce((a, b) => a + b, 0) / times.length)
      : null,
    meanTokens: measured
      ? Math.round((summary.input + summary.output) / measured)
      : null,
    measured,
    prior: rows.filter((v) => v.scope === "prior").length,
    notes: rows.filter((v) => v.scope === "notes").length,
  };
}
function activity(filing: Attempt[], media: Attempt[], now: Date) {
  const buckets = new Map<
    string,
    {
      date: string;
      hoursAgo: number | null;
      source: string;
      model: string;
      rows: Attempt[];
    }
  >();
  const since = day(new Date(now.getTime() - 89 * 24 * hour));
  function add(row: Attempt, source: string) {
    const stamp = new Date(row.startedAt);
    const date = day(stamp);
    if (date < since) return;
    const age = Math.floor((now.getTime() - stamp.getTime()) / hour);
    const hoursAgo = age < 24 ? age : null;
    const model = modelLabel(row.model);
    const key = [date, hoursAgo, source, model].join("/");
    const bucket = buckets.get(key) ?? {
      date,
      hoursAgo,
      source,
      model,
      rows: [] as Attempt[],
    };
    bucket.rows.push(row);
    buckets.set(key, bucket);
  }
  for (const row of filing) add(row, "Filing");
  for (const row of media)
    add(row, row.scope === "notes" ? "Notes" : "Recordings");
  return Array.from(buckets.values(), ({ rows, ...bucket }) => {
    const summary = stats(rows);
    let cached = 0,
      unsplitInput = 0,
      reasoning = 0,
      unsplitOutput = 0,
      savings = 0,
      detailed = 0;
    for (const { usage: u, model } of rows) {
      if (!u) continue;
      if (u.cached_input_tokens === undefined) unsplitInput += u.input_tokens;
      else cached += u.cached_input_tokens;
      if (u.reasoning_output_tokens === undefined)
        unsplitOutput += u.output_tokens;
      else reasoning += u.reasoning_output_tokens;
      if (
        u.cached_input_tokens !== undefined &&
        u.cache_write_input_tokens !== undefined
      ) {
        const actual = estimatedUsd(model, u);
        const baseline = estimatedUsd(model, {
          ...u,
          cached_input_tokens: 0,
          cache_write_input_tokens: 0,
        });
        if (actual !== null && baseline !== null) {
          detailed++;
          savings += baseline - actual;
        }
      }
    }
    return {
      ...bucket,
      calls: summary.calls,
      unknown: summary.unknown,
      priced: summary.priced,
      assumed: summary.assumed,
      prior: summary.prior,
      cost: summary.estimatedUsd ?? 0,
      input: summary.input,
      output: summary.output,
      cached,
      unsplitInput,
      reasoning,
      unsplitOutput,
      savings,
      detailed,
    };
  });
}

export async function usage(config: AcademicConfig, now: Date) {
  const [filing, media] = await Promise.all([
    history("filing", config, now),
    history("media", config, now),
  ]);
  const today = day(now);
  const period = (since: string) => {
    const select = (rows: Attempt[]) =>
      rows.filter((t) => day(new Date(t.startedAt)) >= since);
    const academic = select(filing.rows),
      lessons = select(media.rows);
    return {
      since: since || null,
      total: stats([...academic, ...lessons]),
      models: Array.from(
        Map.groupBy([...academic, ...lessons], (r) => modelLabel(r.model)),
        ([model, rows]) => ({ model, ...stats(rows) }),
      ).sort((a, b) => b.calls - a.calls),
      filing: stats(academic),
      media: stats(lessons),
    };
  };
  return {
    activity: activity(filing.rows, media.rows, now),
    spend: [filing.current, media.current],
    priceDate,
    incomplete: [filing, media]
      .filter((v) => v.partial || v.current.status === "invalid")
      .map((v) => v.current.label),
    periods: {
      today: period(today),
      week: period(monday(now)),
      month: period(`${today.slice(0, 7)}-01`),
      all: period(""),
    },
  };
}
