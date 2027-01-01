import { constants } from "node:buffer";
import { dirname, join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import type { AcademicConfig } from "../config/index.js";
import { decode } from "../imports/records.js";
import { reason } from "../imports/targets.js";
import { readNoFollow } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { writeFileAtomically } from "../write-file-atomically.js";
import { type Answer, answer, classify, type Packet } from "./classify.js";

const count = z.int().nonnegative();
const usage = z.object({
  input_tokens: count,
  output_tokens: count,
  cached_input_tokens: count.optional(),
  reasoning_output_tokens: count.optional(),
  cache_write_input_tokens: count.optional(),
});
const attempt = z.strictObject({
  startedAt: z.iso.datetime(),
  packet: z.string(),
  model: z.string(),
  effort: z.string(),
  editions: z.array(z.string()),
  keys: z.array(z.string()).optional(),
  status: z.enum(["reserved", "failed", "complete", "overrun"]),
  elapsedMs: count.nullable(),
  inspections: count.optional(),
  usage: usage.nullable(),
  charged: count,
  retry: z.boolean(),
});
export type ReaderAttempt = z.infer<typeof attempt>;
export const ledger = z.strictObject({
  version: z.literal(1),
  week: z.iso.date(),
  attempts: z.array(attempt),
  saved: z.array(z.strictObject({ key: z.string(), choice: answer })),
});
type Ledger = z.infer<typeof ledger>;
const savedChoice = z.strictObject({
  key: z.string(),
  choice: answer,
});
const secondLook = z.strictObject({
  identified: z.iso.date(),
  first: answer,
  checked: z
    .strictObject({
      day: z.iso.date(),
      key: z.string(),
      choice: answer.optional(),
    })
    .optional(),
});
type SecondLook = z.infer<typeof secondLook>;
export const filingHistory = ledger.omit({ saved: true }).extend({
  attempts: z.array(attempt.omit({ packet: true, editions: true, keys: true })),
});
type Item = Packet["items"][number];
export const correctionCandidate = (item: Item) =>
  item.kind === "attachment" &&
  !!item.history?.length &&
  /correct|revis|amend|updated?|errat/iu.test(item.name);
const reviewModels = {
  ordinary: { model: "gpt-6-luna", effort: "max", failures: 2 },
  daily: { model: "gpt-6.2-sol", effort: "low", failures: 2 },
  weekly: { model: "gpt-6.3-astra", effort: "low", failures: 1 },
};
type Pass = keyof typeof reviewModels;

export function monday(date: Date) {
  const local = new Date(date.getTime() + 8 * 3600000);
  local.setUTCDate(local.getUTCDate() - ((local.getUTCDay() + 6) % 7));
  return local.toISOString().slice(0, 10);
}

async function load(path: string, week: string): Promise<Ledger> {
  if (!(await optionalLstat(path)))
    return { version: 1, week, attempts: [], saved: [] };
  const record = decode(
    await readNoFollow(path, constants.MAX_STRING_LENGTH),
    z.strictObject({ data: ledger, digest: z.string() }),
    "filing usage. Restore the last verified ledger before retrying",
  );
  if (
    sha256(JSON.stringify(record.data)) !== record.digest ||
    record.data.week > week
  )
    throw new Error("Check the filing usage ledger and clock before retrying.");
  if (record.data.week !== week && record.data.attempts.length) {
    const data = filingHistory.parse({
      version: 1,
      week: record.data.week,
      attempts: record.data.attempts.map(
        ({ packet, editions, keys, ...cost }) => cost,
      ),
    });
    const file = join(dirname(path), `filing-week-${data.week}.json`);
    const bytes = JSON.stringify({
      data,
      digest: sha256(JSON.stringify(data)),
    });
    const prior = await optionalLstat(file);
    if (!prior) await writeFileAtomically(file, bytes, 0o600);
    if ((await readNoFollow(file, constants.MAX_STRING_LENGTH)) !== bytes)
      throw new Error("Check the archived filing usage before retrying.");
  }
  return {
    ...record.data,
    week,
    attempts: record.data.week === week ? record.data.attempts : [],
  };
}

async function save(path: string, data: Ledger) {
  data = ledger.parse(data);
  const digest = sha256(JSON.stringify(data));
  await writeFileAtomically(path, JSON.stringify({ data, digest }), 0o600);
}

export class FilingReader {
  readonly attempts: ReaderAttempt[] = [];
  constructor(
    private directory: string,
    private options: AcademicConfig["ntulearn"],
    private now: Date,
    private scheduled = false,
  ) {}

  async read(
    packet: Packet,
    context: string,
    accept: (a: Answer, item: Item) => Promise<string | undefined>,
    defer: (id: string, error: unknown) => void,
    options?: {
      reconsider?: boolean;
      audit?: "daily" | "weekly";
      correctionDue?: (id: string) => Promise<string | undefined>;
    },
  ) {
    if (!packet.items.length) return;
    const path = join(this.directory, "filing-reader.json");
    const week = monday(this.now);
    const singapore = new Date(this.now.getTime() + 8 * 3600000);
    const day = singapore.toISOString().slice(0, 10);
    const executable = this.options?.codexPath;
    const { items, ...scope } = packet;
    scope.units = scope.units.filter(
      ({ unit, topics, weeks, related }) =>
        unit !== "Course materials" ||
        topics.length !== 1 ||
        topics[0] !== unit ||
        weeks?.length ||
        related?.length,
    );
    const studyIdentity = sha256(JSON.stringify([2, context, scope]));
    const resourceIdentity = sha256(JSON.stringify([3, context, scope]));
    const evidenceKey = (item: Item, identity: string) =>
      sha256(identity + JSON.stringify(item));
    const key = (item: Item, choice: Answer) =>
      evidenceKey(
        item,
        ["resource", "source-only", "notice", "hold"].includes(choice.kind)
          ? resourceIdentity
          : studyIdentity,
      );
    const archivePath = (key: string) =>
      join(this.directory, `filing-choice-${sha256(key)}.json`);
    async function archivedChoice(item: Item) {
      for (const identity of [studyIdentity, resourceIdentity]) {
        const expected = evidenceKey(item, identity);
        const file = archivePath(expected);
        if (!(await optionalLstat(file))) continue;
        const { data, digest } = decode(
          await readNoFollow(file, 1024 * 1024),
          z.strictObject({ data: savedChoice, digest: z.string() }),
          "archived filing choice",
        );
        if (
          data.key !== expected ||
          data.choice.id !== item.id ||
          key(item, data.choice) !== expected ||
          sha256(JSON.stringify(data)) !== digest
        )
          throw new Error(
            "Check the archived filing decision before retrying.",
          );
        return data;
      }
    }
    const reconsiderationIdentity = sha256(
      JSON.stringify(
        options?.audit
          ? [4, context, scope, options.audit]
          : [4, context, scope],
      ),
    );
    const reconsiderationKey = (item: Item) =>
      sha256(reconsiderationIdentity + JSON.stringify(item));
    const reconsideredPath = (item: Item) =>
      join(this.directory, `filing-reconsidered-${sha256(item.id)}.json`);
    const correctionAttemptPath = (item: Item) =>
      join(this.directory, `filing-correction-attempt-${sha256(item.id)}`);
    const secondLookPath = (item: Item) =>
      join(this.directory, `filing-second-look-${sha256(item.id)}.json`);
    async function readSecondLook(item: Item) {
      const file = secondLookPath(item);
      if (!(await optionalLstat(file))) return undefined;
      const { data: state, digest } = decode(
        await readNoFollow(file, 32 * 1024),
        z.strictObject({ data: secondLook, digest: z.string() }),
        "daily filing review",
      );
      if (
        digest !== sha256(JSON.stringify(state)) ||
        state.first.id !== item.id ||
        (state.checked?.choice && state.checked.choice.id !== item.id) ||
        state.identified > day ||
        (state.checked &&
          (state.checked.day <= state.identified || state.checked.day > day))
      )
        throw new Error(
          "Check the daily filing review and clock before retrying.",
        );
      return state;
    }
    const saveSecondLook = (item: Item, data: SecondLook) =>
      writeFileAtomically(
        secondLookPath(item),
        JSON.stringify({ data, digest: sha256(JSON.stringify(data)) }),
        0o600,
      );
    async function readReconsidered(item: Item) {
      const file = reconsideredPath(item);
      if (!(await optionalLstat(file))) return undefined;
      return decode(
        await readNoFollow(file, 16 * 1024),
        savedChoice,
        "prior filing reconsideration",
      );
    }
    let data: Ledger;
    try {
      data = await load(path, week);
    } catch (error) {
      for (const item of items) defer(item.id, error);
      return;
    }
    const pending: Record<Pass, Item[]> = {
      ordinary: [],
      daily: [],
      weekly: [],
    };
    const uncertain = new Map<string, SecondLook>();
    const dailyKey = (item: Item) => evidenceKey(item, studyIdentity);
    const rememberUncertainty = async (
      item: Item,
      choice: Answer,
      issue: string,
    ) => {
      if (this.scheduled && !options?.reconsider)
        await saveSecondLook(item, { identified: day, first: choice });
      defer(item.id, new Error(issue));
    };
    for (const item of items) {
      try {
        const cached = options?.reconsider
          ? await readReconsidered(item)
          : (data.saved.find(
              (s) => s.choice.id === item.id && s.key === key(item, s.choice),
            ) ?? (await archivedChoice(item)));
        if (options?.reconsider) {
          if (
            cached?.choice.id === item.id &&
            cached.key === reconsiderationKey(item)
          ) {
            const issue = await accept(cached.choice, item);
            if (issue) defer(item.id, new Error(issue));
          } else pending[options.audit ?? "weekly"].push(item);
          continue;
        }
        if (correctionCandidate(item)) {
          if (this.scheduled && !options?.correctionDue)
            throw new Error(
              "Weekly correction needs a verified retained receipt.",
            );
          const due = await options?.correctionDue?.(item.id);
          if (due)
            throw new Error(
              `Correction queued for the week of ${due} (Singapore). Manual filing or --decisions can review it sooner.`,
            );
          if (cached?.choice.id === item.id) {
            const issue = await accept(cached.choice, item);
            if (issue) defer(item.id, new Error(issue));
            continue;
          }
          if (
            this.scheduled &&
            (await optionalLstat(correctionAttemptPath(item)))
          )
            throw new Error(
              "An automatic correction review was already attempted. Run manual filing or supply --decisions.",
            );
          pending.weekly.push(item);
          continue;
        }
        const state = await readSecondLook(item);
        if (state?.checked?.choice && state.checked.key === dailyKey(item)) {
          const issue = await accept(state.checked.choice, item);
          if (issue) defer(item.id, new Error(issue));
          continue;
        }
        const issue =
          cached?.choice.id === item.id
            ? await accept(cached.choice, item)
            : undefined;
        if (cached?.choice.id === item.id && !issue) continue;
        if (
          this.scheduled &&
          state &&
          state.identified < day &&
          state.checked?.day !== day &&
          singapore.getUTCHours() >= 6
        ) {
          uncertain.set(item.id, state);
          pending.daily.push(item);
        } else if (issue && cached) {
          if (!state) await rememberUncertainty(item, cached.choice, issue);
          else defer(item.id, new Error(issue));
        } else if (!this.scheduled || !state) {
          pending.ordinary.push(item);
        } else {
          defer(item.id, new Error("Awaiting the next daily filing review."));
        }
      } catch (error) {
        defer(item.id, error);
      }
    }
    for (const pass of ["ordinary", "daily", "weekly"] as const) {
      const { model, effort, failures } = reviewModels[pass];
      const itemKey = options?.reconsider ? reconsiderationKey : dailyKey;
      const candidates = pending[pass].filter((item) => {
        if (
          this.scheduled &&
          options?.reconsider &&
          data.attempts.some(
            (row) =>
              row.model === model &&
              row.editions.includes(item.id) &&
              (!options.audit || row.keys?.includes(itemKey(item))),
          )
        )
          return false;
        if (
          !this.scheduled ||
          data.attempts.filter(
            (row) =>
              row.model === model &&
              row.status !== "complete" &&
              row.keys?.includes(itemKey(item)),
          ).length < failures
        )
          return true;
        defer(
          item.id,
          new Error(
            "Repeated reader failure. Review this item manually or retry next week.",
          ),
        );
        return false;
      });
      for (let start = 0; start < candidates.length; ) {
        const batch = candidates.slice(start, start + 6);
        const request = {
          ...scope,
          items: batch.map(({ nearby, history, duplicates, ...item }) => {
            const prior = uncertain.get(item.id)?.first;
            return {
              ...item,
              body: item.body.slice(0, 760),
              ...(nearby?.length
                ? { nearby: [...new Set(nearby)].slice(0, 3) }
                : {}),
              ...(prior
                ? {
                    history: [
                      ...(history ?? []).slice(-2),
                      `Earlier proposal needed verification (${prior.kind}). ${prior.evidence.slice(0, 280)} ${prior.missing.slice(0, 160)}`,
                    ],
                  }
                : history?.length
                  ? { history: history.slice(-3) }
                  : {}),
              ...(duplicates?.length
                ? { duplicates: [...new Set(duplicates)].slice(0, 3) }
                : {}),
            };
          }),
        };
        let text = JSON.stringify(request);
        while (batch.length > 1 && Buffer.byteLength(text) > 16000) {
          batch.pop();
          request.items.pop();
          text = JSON.stringify(request);
        }
        start += batch.length;
        try {
          if (!executable)
            throw new Error(
              "No filing reader configured. Inspect this item and supply its classification or configure codexPath.",
            );
          if (Buffer.byteLength(text) > 16000)
            throw new Error(
              "Too much context for one filing decision. Review the listed editions and supply --decisions.",
            );
          const id = sha256(text);
          if (
            this.scheduled &&
            data.attempts.filter(
              (r) =>
                r.packet === id && r.model === model && r.status !== "complete",
            ).length >= failures
          )
            throw new Error(
              "Repeated reader failure. Review this packet manually or retry next week.",
            );
          const row: ReaderAttempt = {
            startedAt: new Date().toISOString(),
            packet: id,
            editions: batch.map((i) => i.id),
            keys: batch.map(itemKey),
            model,
            effort,
            status: "reserved",
            usage: null,
            elapsedMs: null,
            charged: 0,
            retry: data.attempts.some(
              (r) => r.packet === id && r.model === model,
            ),
          };
          data.attempts.push(row);
          await save(path, data);
          this.attempts.push(row);
          const start = performance.now();
          try {
            if (pass === "weekly" && this.scheduled && !options?.reconsider) {
              for (const item of batch)
                await writeFileAtomically(
                  correctionAttemptPath(item),
                  "",
                  0o600,
                );
            }
            for (const item of batch) {
              const state = uncertain.get(item.id);
              if (state)
                await saveSecondLook(item, {
                  ...state,
                  checked: { day, key: dailyKey(item) },
                });
            }
            const result = await classify(
              executable,
              this.directory,
              [request],
              model,
              effort,
              batch.map((item, index) => {
                const history = request.items[index]?.history;
                return uncertain.has(item.id) && history
                  ? { ...item, history }
                  : item;
              }),
            );
            row.inspections = result.inspections;
            const observed = usage.safeParse(result.usage);
            if (observed.success) {
              row.usage = observed.data;
              row.charged =
                observed.data.input_tokens + observed.data.output_tokens;
            }
            for (const choice of result.items) {
              const item = batch.find((i) => i.id === choice.id);
              if (item) {
                const state = uncertain.get(item.id);
                if (state) {
                  await saveSecondLook(item, {
                    ...state,
                    checked: { day, key: dailyKey(item), choice },
                  });
                  continue;
                }
                const saved = {
                  key: options?.reconsider
                    ? reconsiderationKey(item)
                    : key(item, choice),
                  choice,
                };
                if (options?.reconsider)
                  await writeFileAtomically(
                    reconsideredPath(item),
                    JSON.stringify(saved),
                    0o600,
                  );
                else data.saved.push(saved);
              }
            }
            for (const saved of data.saved.slice(0, -512)) {
              const digest = sha256(JSON.stringify(saved));
              await writeFileAtomically(
                archivePath(saved.key),
                JSON.stringify({ data: saved, digest }),
                0o600,
              );
            }
            data.saved = data.saved.slice(-512);
            row.status = "complete";
          } finally {
            if (row.status === "reserved") row.status = "failed";
            row.elapsedMs = Math.round(performance.now() - start);
            await save(path, data);
          }
          for (const item of batch) {
            const state = uncertain.get(item.id);
            const choice = state
              ? (await readSecondLook(item))?.checked?.choice
              : options?.reconsider
                ? (await readReconsidered(item))?.choice
                : data.saved.find(
                    (s) =>
                      s.choice.id === item.id && s.key === key(item, s.choice),
                  )?.choice;
            if (!choice) continue;
            const issue = await accept(choice, item);
            if (!issue) continue;
            if (pass === "ordinary")
              await rememberUncertainty(item, choice, issue);
            else defer(item.id, new Error(issue));
          }
        } catch (error) {
          for (const item of batch) defer(item.id, new Error(reason(error)));
        }
      }
    }
  }
}
