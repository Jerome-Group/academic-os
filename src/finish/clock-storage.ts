import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { nativeIntervalSchema, sameNativeInterval } from "./clock-interval.js";
import type { Receipt } from "./journal.js";
import { integer, text } from "./journal-effort.js";
import type { FinishForecast } from "./request.js";
import type { Planned } from "./time.js";

const hash = z.string().regex(/^[0-9a-f]{64}$/u);
const clockTimestamp = z.iso.datetime({ offset: true });
const nativeWitnessSchema = z.strictObject({
  observedAt: clockTimestamp,
  providerVersion: hash,
});
const releaseSchema = z.strictObject({
  observedAt: clockTimestamp,
  providerVersion: hash,
  observed: nativeIntervalSchema.nullable(),
  retainRef: z.string().min(1).max(512).optional(),
});
export type ClockRelease = z.infer<typeof releaseSchema>;

const originalBindingSchema = z.strictObject({
  interval: nativeIntervalSchema,
  before: nativeIntervalSchema.nullable(),
  observedAt: clockTimestamp,
  providerIdentity: hash,
  token: hash,
  replaceRef: z.string().min(1).max(512).optional(),
  status: z.enum(["open", "completed"]).optional(),
  completedAt: clockTimestamp.optional(),
  providerDay: z.iso.date().nullable().optional(),
  released: releaseSchema.optional(),
});
const nativeBindingSchema = originalBindingSchema.extend({
  otherReleases: z
    .array(
      z.strictObject({
        taskId: z.string().min(1).max(512),
        release: releaseSchema,
      }),
    )
    .optional(),
  history: z
    .array(
      z.strictObject({
        binding: originalBindingSchema,
        witness: nativeWitnessSchema.optional(),
      }),
    )
    .optional(),
});

const planned = (alias: string) => `(
  json_extract(${alias}.intent, '$.action') = 'plan'
  OR json_extract(${alias}.intent, '$.task.name') IN ('create', 'change')
)`;
const newerPlacement = (alias: string) => `EXISTS (
  SELECT 1 FROM revisions newer
  WHERE newer.task_list = ${alias}.task_list AND newer.task_id = ${alias}.task_id
    AND newer.current = 1 AND newer.phase = 'done' AND newer.rowid > ${alias}.rowid
    AND json_type(newer.intent, '$.retirement') IS NULL
)`;

const occupiedPlacement = (alias: string) => `EXISTS (
  SELECT 1 FROM native_clock own JOIN revisions actual ON actual.digest = own.digest
  WHERE own.task_list = ${alias}.task_list AND own.task_id = ${alias}.task_id
    AND (actual.target, actual.session, actual.activity) <> (${alias}.target, ${alias}.session, ${alias}.activity)
    AND (own.witness IS NOT NULL OR actual.current = 1)
    AND json_type(own.binding, '$.released') IS NULL
    AND IFNULL(${planned("actual")}, 0) = 0
)`;
const displacedPlacement = (alias: string) =>
  `(IFNULL(${planned(alias)}, 0) AND (${newerPlacement(alias)} OR ${occupiedPlacement(alias)}))`;

export type ClockRoute = { occupied: boolean; newer: boolean };

type ClockBinding = z.infer<typeof nativeBindingSchema>;
type ClockWitness = z.infer<typeof nativeWitnessSchema>;

export type ClockSlot = {
  slot: number;
  listId: string;
  taskId: string;
  binding: ClockBinding;
  witness?: ClockWitness;
};

export function clockStore(database: DatabaseSync) {
  function read(digest: string): ClockSlot[] {
    return database
      .prepare("SELECT * FROM native_clock WHERE digest = ? ORDER BY slot")
      .all(digest)
      .map((row) => ({
        slot: integer(row, "slot"),
        listId: text(row, "task_list"),
        taskId: text(row, "task_id"),
        binding: nativeBindingSchema.parse(JSON.parse(text(row, "binding"))),
        ...(row.witness !== null && {
          witness: nativeWitnessSchema.parse(JSON.parse(text(row, "witness"))),
        }),
      }));
  }
  return {
    read,
    confirmsReplacement(
      targetKey: string,
      replacement: NonNullable<FinishForecast["replacing"]>,
    ) {
      const { digest, sessionId, activityId, listId, taskId, before } =
        replacement;
      const row = database
        .prepare(`SELECT c.binding FROM native_clock c JOIN revisions r
          ON c.digest = r.digest
          WHERE r.target = ? AND r.session = ? AND r.activity = ?
            AND r.digest = ? AND r.current = 1 AND r.phase = 'done' AND ${planned("r")}
            AND r.task_list = ? AND r.task_id = ?
            AND c.slot = 0 AND c.task_list = r.task_list AND c.task_id = r.task_id
            AND c.witness IS NOT NULL AND NOT ${displacedPlacement("r")}
            AND json_type(c.binding, '$.released') IS NULL
            AND c.required = (
              SELECT count(witness) FROM native_clock WHERE digest = c.digest
            )`)
        .get(targetKey, sessionId, activityId, digest, listId, taskId);
      return Boolean(
        row &&
          sameNativeInterval(
            nativeBindingSchema.parse(JSON.parse(text(row, "binding")))
              .interval,
            before,
          ),
      );
    },
    *currentIntervals(
      replacingDigest: string | undefined,
      onUncertain?: (interval: ClockBinding["interval"]) => void,
    ) {
      for (const row of database
        .prepare(`
        SELECT c.binding, (c.witness IS NULL AND
          (r.current = 0 OR ${displacedPlacement("r")})) AS uncertain
        FROM native_clock c JOIN revisions r ON c.digest = r.digest
        WHERE (r.current = 1 OR c.witness IS NULL)
          AND (? IS NULL OR c.digest <> ? OR c.slot <> 0)
          AND json_type(c.binding, '$.released') IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM native_clock later JOIN revisions newer ON newer.digest = later.digest
            WHERE later.task_list = c.task_list AND later.task_id = c.task_id
              AND later.witness IS NOT NULL AND newer.rowid > r.rowid
          )
      `)
        .iterate(replacingDigest ?? null, replacingDigest ?? null)) {
        const { interval } = nativeBindingSchema.parse(
          JSON.parse(text(row, "binding")),
        );
        if (row.uncertain === 1) onUncertain?.(interval);
        yield interval;
      }
    },
    observedPlans(origin?: number, includePrepared = false) {
      const plans = new Map<number, Extract<Planned, { kind: "intervals" }>>();
      const rows = database
        .prepare(`
        SELECT r.plan_origin, r.digest, c.binding
        FROM revisions r JOIN native_clock c ON c.digest = r.digest
        WHERE (? IS NULL OR r.plan_origin = ?) AND ${planned("r")}
          AND (
            (? = 1 AND r.current = 1 AND json_extract(r.plan, '$.kind') = 'minutes'
              AND json_type(c.binding, '$.released') IS NULL AND NOT ${displacedPlacement("r")})
            OR EXISTS (
              SELECT count(*) FROM native_clock verified WHERE verified.digest = r.digest
              HAVING count(verified.witness) = max(verified.required)
            )
          )
        ORDER BY r.rowid, c.slot
      `)
        .iterate(origin ?? null, origin ?? null, includePrepared ? 1 : 0);
      let group:
        | { digest: string; plan: Extract<Planned, { kind: "intervals" }> }
        | undefined;
      for (const row of rows) {
        const digest = text(row, "digest");
        const key = integer(row, "plan_origin");
        const { interval } = nativeBindingSchema.parse(
          JSON.parse(text(row, "binding")),
        );
        if (group?.digest !== digest) {
          group = { digest, plan: { kind: "intervals", intervals: [] } };
          plans.set(key, group.plan);
        }
        group.plan.intervals.push(interval);
      }
      return plans;
    },
    route(receipt: Receipt): ClockRoute {
      const link = receipt.taskLink;
      if (!link) return { occupied: false, newer: false };
      const row = database
        .prepare(`
        SELECT ${occupiedPlacement("r")} AS occupied, ${newerPlacement("r")} AS newer
        FROM revisions r WHERE r.digest = ?
      `)
        .get(receipt.digest);
      return { occupied: row?.occupied === 1, newer: row?.newer === 1 };
    },
    hasOtherPrepared(listId: string, taskId: string, digest: string) {
      return (
        database
          .prepare(`
        SELECT 1 FROM native_clock c JOIN revisions r ON c.digest = r.digest
        WHERE c.task_list = ? AND c.task_id = ? AND c.digest <> ?
          AND c.witness IS NULL AND r.current = 1
          AND json_type(c.binding, '$.released') IS NULL
          AND NOT ${displacedPlacement("r")}
        LIMIT 1
      `)
          .get(listId, taskId, digest) !== undefined
      );
    },
    previous(listId: string, taskId: string, digest: string) {
      const row = database
        .prepare(
          `SELECT binding FROM native_clock WHERE task_list = ? AND task_id = ? AND digest <> ? AND witness IS NOT NULL
           AND json_type(binding, '$.released') IS NULL ORDER BY rowid DESC LIMIT 1`,
        )
        .get(listId, taskId, digest);
      return row && nativeBindingSchema.parse(JSON.parse(text(row, "binding")));
    },
    bind(digest: string, required: number, slot: ClockSlot) {
      database
        .prepare(
          "INSERT INTO native_clock (digest, slot, required, task_list, task_id, binding) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(
          digest,
          slot.slot,
          required,
          slot.listId,
          slot.taskId,
          JSON.stringify(nativeBindingSchema.parse(slot.binding)),
        );
      return read(digest);
    },
    rebind(digest: string, prior: ClockSlot, binding: ClockBinding) {
      const { history, otherReleases, ...previousBinding } = prior.binding;
      const checked = nativeBindingSchema.parse({
        ...binding,
        ...(otherReleases && { otherReleases }),
        history: [
          ...(history ?? []),
          {
            binding: previousBinding,
            ...(prior.witness && { witness: prior.witness }),
          },
        ],
      });
      database
        .prepare(
          "UPDATE native_clock SET binding = ?, witness = NULL WHERE digest = ? AND slot = ?",
        )
        .run(JSON.stringify(checked), digest, prior.slot);
      return read(digest);
    },
    release(
      digest: string,
      slot: ClockSlot,
      released: ClockRelease,
      surplusTaskId?: string,
    ) {
      const otherTask =
        surplusTaskId !== undefined && surplusTaskId !== slot.taskId;
      const binding = otherTask
        ? {
            ...slot.binding,
            otherReleases: [
              ...(slot.binding.otherReleases ?? []).filter(
                ({ taskId }) => taskId !== surplusTaskId,
              ),
              { taskId: surplusTaskId, release: released },
            ],
          }
        : { ...slot.binding, released };
      database
        .prepare(
          "UPDATE native_clock SET binding = ? WHERE digest = ? AND slot = ? AND (witness IS NULL OR ? = 1)",
        )
        .run(
          JSON.stringify(nativeBindingSchema.parse(binding)),
          digest,
          slot.slot,
          surplusTaskId === undefined ? 0 : 1,
        );
      return read(digest);
    },
    witness(digest: string, slot: number, witness: ClockWitness) {
      database
        .prepare(
          "UPDATE native_clock SET witness = ? WHERE digest = ? AND slot = ?",
        )
        .run(JSON.stringify(nativeWitnessSchema.parse(witness)), digest, slot);
      return read(digest);
    },
  };
}

export type ClockStore = ReturnType<typeof clockStore>;

export function pendingClockSql() {
  const open = `task_id IS NOT NULL AND json_type(intent, '$.retirement') IS NULL AND NOT ${displacedPlacement("revisions")}`;
  return `${open} AND (
    NOT EXISTS (
      SELECT count(*) FROM native_clock c
      WHERE c.digest = revisions.digest
      HAVING count(c.witness) = max(c.required)
    ) OR EXISTS (
      SELECT 1 FROM json_each(?, CASE WHEN ${planned("revisions")} THEN '$.planned' ELSE '$.actual' END)
      WHERE json_extract(value, '$[0]') = revisions.target
        AND json_extract(value, '$[1]') = revisions.session
        AND json_extract(value, '$[2]') = revisions.activity
    )
  )`;
}

export function surplusClockSql() {
  return `phase = 'done' AND task_id IS NOT NULL AND NOT IFNULL(${planned("revisions")}, 0)
    AND EXISTS (
      SELECT 1 FROM revisions prior
      WHERE prior.target = revisions.target AND prior.session = revisions.session
        AND prior.activity = revisions.activity AND prior.revision < revisions.revision
        AND prior.phase = 'done' AND prior.task_list = revisions.task_list
        AND prior.task_id = revisions.task_id AND ${planned("prior")}
        AND json_array_length(prior.plan, '$.intervals') > 1
    )`;
}
