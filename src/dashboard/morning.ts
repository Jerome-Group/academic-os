import { join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { access } from "../imports/attempts.js";
import { digest, envelope } from "../imports/records.js";
import { materialCheck } from "../routine/material-trigger.js";
import type { Campus, Roster } from "./campus.js";
import {
  count,
  exact,
  hour,
  type Observation,
  observation,
  optional,
  receipt,
  showWhen,
  stamp,
  unknown,
} from "./observation.js";

const names = z.array(z.string());
const launch = z.object({
  schemaVersion: z.literal(1),
  lastAttempt: stamp,
  lastCompletedAt: stamp.nullable(),
  exitCode: count,
  status: z.enum(["completed", "waiting", "attention", "failed", "timed-out"]),
});
function overdue(now: Date, at: string) {
  const due =
    Math.floor((now.getTime() + 2 * hour) / (24 * hour)) * 24 * hour - 2 * hour;
  return Date.parse(at) < due && now.getTime() >= due + hour;
}
export async function morningJob(root: string, path: string, now: Date) {
  const {
    lastAttempt: at,
    lastCompletedAt: last,
    exitCode: code,
    status,
  } = await receipt(
    join(root, "morning-launcher", `${sha256(path)}.json`),
    launch,
  );
  showWhen(now, at, last);
  const next = "Check the morning launcher on the Mini.";
  if (
    (status === "completed") !== (code === 0) ||
    (status === "completed" && at !== last) ||
    (["waiting", "attention"].includes(status) && code !== 2)
  )
    return unknown(next);
  if (status === "failed" || status === "timed-out")
    return observation(
      "failed",
      at,
      last,
      status === "timed-out"
        ? `Morning job timed out. ${next}`
        : code === 2
          ? "Exit 2 · Partial run. Check site results under Morning filing."
          : `Exit ${code} · ${next}`,
    );
  if (overdue(now, at)) return observation("overdue", at, last, next);
  if (status === "attention")
    return observation(
      "review",
      at,
      last,
      "Review the morning filing report for gaps.",
    );
  if (status === "waiting")
    return observation(
      "pending",
      at,
      last,
      "Ran with locked or empty sites. The next run checks them again.",
    );
  return observation("current", at, last, "Last launcher run completed.");
}
const morningReport = z.object({
  observedAt: stamp,
  covered: count,
  gaps: names,
  filing: z.object({
    schemaVersion: z.literal(1),
    processed: names,
    pending: names,
    failed: names,
    readerCalls: count,
    placed: count,
    lessons: count,
    profiles: names,
    gaps: count,
  }),
  imports: z.object({
    schemaVersion: z.literal(2),
    attemptId: envelope.attemptId.nullish(),
    weekly: z.object({ attemptId: envelope.attemptId.nullish() }).optional(),
    sites: z.array(
      z.object({
        siteId: digest.optional(),
        key: z.string().optional(),
        target: z.string(),
        status: z.string(),
        access: access.nullish(),
        entries: count.optional(),
        unread: names.optional(),
      }),
    ),
  }),
});
export async function morning(
  root: string,
  roster: Roster,
  now: Date,
  daily: Campus | null,
  weekly: Campus | null,
) {
  const report = await receipt(
    join(root, "morning", "latest.json"),
    morningReport,
    8 * 1024 * 1024,
  );
  const { observedAt: at, filing, imports } = report;
  showWhen(now, at, null);
  const enabled = imports.sites.filter((s) => s.status !== "excluded");
  const ids = roster.sites.map((s) => s.siteId);
  if (
    !roster.approved ||
    !exact(
      ids,
      enabled.map((s) => s.siteId ?? ""),
    ) ||
    !exact(
      enabled.map((s) => s.key ?? ""),
      [...filing.processed, ...filing.failed, ...filing.pending],
    )
  )
    return null;
  const late = overdue(now, at);
  const compare = (run: Campus | null, id: string | null | undefined) => {
    if (!run?.id || run.id === id) return null;
    return run.at && run.at > at ? "newer" : "mismatch";
  };
  const pull = compare(daily, imports.attemptId);
  const check =
    pull === "newer"
      ? await optional(() =>
          receipt(join(root, "filing", "material-check.json"), materialCheck),
        )
      : null;
  const video = compare(weekly, imports.weekly?.attemptId);
  let waiting = false;
  const sites = new Map<string, Observation>();
  for (const route of roster.sites) {
    const item = enabled.find((s) => s.siteId === route.siteId);
    const key = item?.key;
    if (!item || !key || item.target !== route.destination) {
      sites.set(route.siteId, unknown("Check the target and morning receipt."));
      continue;
    }
    const done = filing.processed.includes(key) && item.status === "current";
    const attempts = [
      pull,
      weekly?.sites.get(route.siteId)?.state === "disabled" ? null : video,
    ];
    const held =
      item.access === "locked" ||
      (item.access === "empty" && !item.unread?.length);
    const result = () => {
      if (filing.failed.includes(key))
        return observation(
          "failed",
          at,
          null,
          "Inspect imports status and the target records.",
        );
      if (attempts.includes("mismatch"))
        return observation(
          "review",
          at,
          null,
          "Filing and NTULearn attempts differ. Check imports status before relying on this report.",
        );
      if (late)
        return observation(
          "overdue",
          at,
          done ? at : null,
          "Check the 06:00 filing job on the Mini.",
        );
      if (
        done &&
        pull === "newer" &&
        check?.attempt === daily?.id &&
        check?.previous === imports.attemptId &&
        check &&
        check.at <= now.toISOString() &&
        check.at > at &&
        check.unchanged.includes(route.siteId) &&
        attempts[1] === null
      )
        return observation(
          "current",
          check.at,
          at,
          "No new editions since the last filing pass.",
        );
      if (attempts.includes("newer")) {
        waiting = true;
        return observation(
          "pending",
          at,
          done ? at : null,
          "New pull since filing. Waiting for the filing receipt.",
        );
      }
      if (done)
        return observation(
          "processed",
          at,
          at,
          item.entries === undefined
            ? "Processed."
            : `${item.entries} source entries checked.`,
        );
      if (held && filing.pending.includes(key))
        return observation("pending", at, null, "Waiting for course material.");
      return observation(
        "review",
        at,
        null,
        "Inspect imports status for pending decisions.",
      );
    };
    sites.set(route.siteId, result());
  }
  const { processed, pending, failed, placed, lessons, profiles, readerCalls } =
    filing;
  const issue =
    report.covered !== roster.targets.length ||
    report.gaps.length > filing.gaps ||
    [...sites.values()].some((s) => s.level === "action");
  const state = failed.length
    ? "failed"
    : late
      ? "overdue"
      : issue
        ? "review"
        : waiting
          ? "pending"
          : "current";
  const brief = `${processed.length} processed · ${pending.length} pending · ${failed.length} failed`;
  const service = observation(
    state,
    at,
    state === "current" ? at : null,
    `${brief}. ${issue || late ? "Inspect morning status on the Mini." : waiting ? "New pull since filing." : "Scheduled filing complete."}`,
  );
  return {
    service,
    sites,
    totals: {
      covered: report.covered,
      placed,
      lessons,
      profiles: profiles.length,
      readerCalls,
    },
  };
}
