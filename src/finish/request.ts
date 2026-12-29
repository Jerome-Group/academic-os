import { createHash } from "node:crypto";
import { z } from "zod";
import {
  moduleTaskProvenanceKeys,
  researchTaskProvenanceKeys,
} from "../contract/task-register.js";
import { maximumClockSlots, nativeIntervalSchema } from "./clock-interval.js";
import {
  activityKindSchema,
  actualSchema,
  finishDateSchema,
  finishInstantSchema,
  intervalDays,
  planEstimateSchema,
  plannedSchema,
  workloadSchema,
} from "./time.js";

const display = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine(
      (value) => value.trim() === value && !/\p{Cc}/u.test(value),
      "Expected nonempty single-line text without control characters",
    );

function portableComponent(value: string): boolean {
  return (
    value.length > 0 &&
    value.trim() === value &&
    !/[\\/:*?"<>|\p{Cc}]/u.test(value) &&
    !value.endsWith(".") &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(value)
  );
}

const component = display(255).refine(
  portableComponent,
  "Expected a plain portable name",
);
const relativePath = display(1024).refine(
  (value) =>
    value
      .split("/")
      .every((part) => part.length <= 255 && portableComponent(part)),
  "Expected a portable path relative to the selected academic folder",
);
const id = display(512);
const summary = display(1600);
const sha256 = z
  .string()
  .regex(/^[a-fA-F0-9]{64}$/u)
  .toLowerCase();

const targetSchema = z.union([
  z.strictObject({ semester: component, module: component }),
  z.strictObject({ researchProject: component }),
]);

const startupTarget = z.union([
  targetSchema,
  z.strictObject({ module: component, definitionSha256: sha256 }),
  z.strictObject({ researchProject: component, definitionSha256: sha256 }),
]);

const taskEffectSchema = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.enum(["complete", "track"]),
    listId: id,
    taskId: id,
  }),
  z.strictObject({
    name: z.literal("change"),
    listId: id,
    taskId: id,
    doDate: finishDateSchema,
  }),
  z.strictObject({
    name: z.literal("create"),
    listId: id,
    sourceOccurrenceId: id,
    title: display(512),
    doDate: finishDateSchema,
    notes: z
      .string()
      .max(8192)
      .refine((value) => !value.includes("\0"))
      .optional(),
    provenance: z
      .partialRecord(z.enum(researchTaskProvenanceKeys), id)
      .optional(),
  }),
]);

const moduleRecordArea = z.enum([
  "10 Lectures",
  "20 Tutorials",
  "30 Revision",
  "40 Past Papers",
]);
const researchRecordArea = z.enum(["10 Learning", "20 Exercises"]);
const researchMeeting = component.refine(
  (value) =>
    value[10] === " " &&
    (value[11]?.trim().length ?? 0) > 0 &&
    finishDateSchema.safeParse(value.slice(0, 10)).success,
  "Expected a supervisor meeting named YYYY-MM-DD Topic",
);
const researchUnit = component.refine(
  (value) => /^\d{2} \S/u.test(value),
  "Expected a numbered unit NN Title",
);
const recordCursorSchema = z.discriminatedUnion("area", [
  z.strictObject({ area: moduleRecordArea, target: id }),
  z.strictObject({
    area: researchRecordArea,
    meeting: researchMeeting,
    unit: researchUnit,
  }),
]);

export type RecordCursor = z.infer<typeof recordCursorSchema>;

const scopeSchema = z.discriminatedUnion("area", [
  z.strictObject({
    area: moduleRecordArea,
    target: id.optional(),
    assignmentBrief: relativePath.optional(),
    units: z
      .array(id)
      .max(64)
      .refine(
        (units) => new Set(units).size === units.length,
        "Expected distinct Module unit keys",
      ),
  }),
  z.strictObject({
    area: researchRecordArea,
    meeting: researchMeeting,
    thread: id,
    unit: researchUnit,
    basis: z.enum(["source", "owner-question", "supervisor-assignment"]),
  }),
]);

const sourceSchema = z.strictObject({
  file: relativePath,
  locator: id,
  sha256,
  sourceId: id.optional(),
});
const pairedExtension = /\.(tex|pdf)$/iu;

const artifactSchema = z.strictObject({
  path: relativePath,
  sha256,
  role: z.enum([
    "attempt",
    "walkthrough",
    "solutions",
    "concepts",
    "feedback",
    "notes",
    "cheatsheet",
    "other",
  ]),
  inspected: z.boolean().optional(),
});

const retirementSchema = z.strictObject({
  action: z.enum(["close-open", "record-completed"]),
  mode: z.enum(["review", "attempt"]),
  ownerRef: id,
  studyEvidence: z.enum(["unknown", "preparation", "partial"]),
  predecessor: z.strictObject({ path: relativePath, sha256 }).optional(),
});

const sessionRecordSchema = z
  .strictObject({
    scope: scopeSchema,
    priorRecordSha256: sha256.optional(),
    openTask: z.strictObject({ listId: id, taskId: id }).optional(),
    status: z.enum(["complete", "partial", "parked"]),
    studyEvidence: z
      .enum(["reviewed", "attempted", "preparation", "partial"])
      .optional(),
    covered: summary,
    next: summary,
    unaided: summary.optional(),
    sources: z.array(sourceSchema).max(64),
    artifacts: z.array(artifactSchema).max(64),
    outstanding: z.array(summary).max(64),
  })
  .superRefine((record, ctx) => {
    if (
      record.priorRecordSha256 &&
      record.scope.area !== "10 Lectures" &&
      record.scope.area !== "20 Tutorials"
    )
      ctx.addIssue({
        code: "custom",
        path: ["priorRecordSha256"],
        message: "A study continuation requires a Module lecture or tutorial",
      });
    if (record.status === "complete" && record.outstanding.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["outstanding"],
        message: "A complete record cannot have outstanding work",
      });
    }

    if (
      "basis" in record.scope &&
      record.scope.basis === "source" &&
      record.sources.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["sources"],
        message: "Source-based Research records require a source binding",
      });
    }

    const byPath = new Map(
      record.artifacts.map((artifact) => [
        artifact.path.replace(pairedExtension, (extension) =>
          extension.toLowerCase(),
        ),
        artifact,
      ]),
    );
    if (byPath.size !== record.artifacts.length) {
      ctx.addIssue({
        code: "custom",
        path: ["artifacts"],
        message: "Provide each artifact path once",
      });
    }
    for (const [index, artifact] of record.artifacts.entries()) {
      if (artifact.role === "attempt" || artifact.role === "other") continue;
      const extension = pairedExtension.exec(artifact.path);
      if (!extension) continue;
      const stem = artifact.path.slice(0, extension.index);
      const tex = byPath.get(`${stem}.tex`);
      const pdf = byPath.get(`${stem}.pdf`);
      const pairChecked =
        tex?.role === artifact.role &&
        pdf?.role === artifact.role &&
        pdf.inspected === true;
      if (
        !pairChecked &&
        (record.status === "complete" || record.outstanding.length === 0)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["artifacts", index],
          message:
            "Supply matching TeX and inspected PDF artifacts, or list the pending output in a partial or parked record",
        });
      }
    }
  });

const finishIntentSchema = z
  .strictObject({
    action: z.enum(["commit", "plan"]),
    target: targetSchema,
    definitionSha256: sha256,
    sessionId: id,
    activityId: id,
    date: finishDateSchema,
    kind: activityKindSchema,
    title: display(512),
    evidenceRef: id,
    supersedes: sha256.optional(),
    clockCorrections: z
      .array(
        z.strictObject({
          before: nativeIntervalSchema,
          after: nativeIntervalSchema,
        }),
      )
      .min(1)
      .max(128)
      .optional(),
    workload: workloadSchema.optional(),
    plan: plannedSchema.optional(),
    actual: actualSchema.optional(),
    task: taskEffectSchema.optional(),
    record: sessionRecordSchema.optional(),
    retirement: retirementSchema.optional(),
  })
  .superRefine((intent, ctx) => {
    const { action, target, date, plan, actual, task, record, workload } =
      intent;
    const { retirement } = intent;
    if (record?.studyEvidence) {
      const { studyEvidence } = record;
      if (
        (studyEvidence === "reviewed" || studyEvidence === "attempted") &&
        (task?.name === "create" || task?.name === "change")
      )
        ctx.addIssue({
          code: "custom",
          path: ["task", "name"],
          message:
            "Finished study can only complete or track an existing Task.",
        });
      if (
        retirement ||
        record.scope.area !== "40 Past Papers" ||
        (intent.kind !== "final-review" && intent.kind !== "past-assessment") ||
        (studyEvidence === "reviewed" &&
          (intent.kind !== "final-review" || record.status !== "complete")) ||
        (studyEvidence === "attempted" &&
          (intent.kind !== "past-assessment" ||
            record.status !== "complete" ||
            !record.artifacts.some(({ role }) => role === "attempt"))) ||
        ((studyEvidence === "preparation" || studyEvidence === "partial") &&
          record.status === "complete")
      )
        ctx.addIssue({
          code: "custom",
          path: ["record", "studyEvidence"],
          message:
            "Study evidence must match the exact paper, work mode and documented coverage.",
        });
    }
    if (retirement) {
      if (
        action !== "commit" ||
        !("module" in target) ||
        !record ||
        record.scope.area !== "40 Past Papers" ||
        !record.scope.target ||
        record.scope.units.length !== 0 ||
        record.scope.assignmentBrief ||
        record.status === "complete" ||
        record.openTask ||
        record.unaided ||
        plan ||
        actual ||
        workload !== undefined ||
        intent.clockCorrections ||
        intent.kind !==
          (retirement.mode === "review" ? "final-review" : "past-assessment") ||
        task?.name !==
          (retirement.action === "close-open" ? "complete" : "track") ||
        (retirement.predecessor && retirement.action !== "record-completed")
      )
        ctx.addIssue({
          code: "custom",
          path: ["retirement"],
          message:
            "Retirement requires one exact Module past-paper Task, partial or parked coverage, and no effort or scheduling.",
        });
    }
    if (
      intent.clockCorrections &&
      (action !== "commit" ||
        !intent.supersedes ||
        (actual?.kind !== "measured" && actual?.kind !== "estimated") ||
        task?.name === "change" ||
        task?.name === "create")
    )
      ctx.addIssue({
        code: "custom",
        path: ["clockCorrections"],
        message:
          "Exact spell corrections require a superseding actual-work commit.",
      });
    if (plan?.kind === "historical-unknown") {
      const intervals =
        actual?.kind === "measured"
          ? actual.intervals
          : actual?.kind === "estimated" &&
              actual.basis.source === "retrospective"
            ? actual.basis.intervals
            : [];
      const evidencedDate =
        (actual?.kind === "reported" &&
          actual.minutes > 0 &&
          actual.date === date) ||
        intervals.some((span) => {
          const [from, through] = intervalDays(span);
          return from <= date && date <= through;
        });
      if (
        action !== "commit" ||
        task?.name !== "track" ||
        record ||
        workload !== undefined ||
        !evidencedDate
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["plan"],
          message:
            "An unknown historical plan requires tracking an existing completed Task with prior actual-work evidence for this date",
        });
      }
    }
    if (record && "researchProject" in target !== "meeting" in record.scope) {
      ctx.addIssue({
        code: "custom",
        path: ["record", "scope"],
        message: "Record scope must match its target",
      });
    }
    if ("module" in target && task?.name === "create" && task.provenance) {
      const moduleKeys: ReadonlySet<string> = new Set(moduleTaskProvenanceKeys);
      if (Object.keys(task.provenance).some((key) => !moduleKeys.has(key))) {
        ctx.addIssue({
          code: "custom",
          path: ["task", "provenance"],
          message: "Use Module provenance keys for a Module Task",
        });
      }
    }
    if (action === "plan") {
      if (record || actual || task?.name === "complete") {
        ctx.addIssue({
          code: "custom",
          path: ["action"],
          message:
            "Planning accepts scheduling effects without a record, actual effort, or Task completion",
        });
      }
      return;
    }
    if (!record && !(task?.name === "track" && actual)) {
      ctx.addIssue({
        code: "custom",
        path: ["record"],
        message:
          "Commit needs a record or actual effort linked to an existing Task",
      });
    }
    if (record?.openTask && (record.status === "complete" || task)) {
      ctx.addIssue({
        code: "custom",
        path: ["record", "openTask"],
        message:
          "Read-only open Task evidence requires a partial or parked record without a Task effect",
      });
    }
    if (
      task?.name === "complete" &&
      record?.status !== "complete" &&
      !retirement
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["task", "name"],
        message: "Task completion requires a complete record with coverage",
      });
    }
  });

const clockCoordinates = {
  action: z.literal("clock"),
  target: targetSchema,
  sessionId: id,
  activityId: id,
  digest: sha256,
  slot: z
    .number()
    .int()
    .min(0)
    .max(maximumClockSlots - 1),
  taskId: id,
  source: z.literal("computer-use"),
  nonrecurring: z.literal(true),
  observedAt: z.iso.datetime({ offset: true }),
  interval: nativeIntervalSchema,
};

const clockRequestSchema = z.discriminatedUnion("stage", [
  z.strictObject({
    ...clockCoordinates,
    stage: z.literal("prepare"),
    before: nativeIntervalSchema.nullable(),
    replaceRef: id.optional(),
    replacementObservation: sha256.optional(),
  }),
  z.strictObject({
    ...clockCoordinates,
    stage: z.literal("witness"),
    binding: sha256,
  }),
  z.strictObject({
    ...clockCoordinates,
    stage: z.literal("release"),
    binding: sha256.optional(),
    observed: nativeIntervalSchema.nullable(),
    retainRef: id.optional(),
  }),
]);

const forecastSchema = z.strictObject({
  horizon: z
    .strictObject({ start: finishInstantSchema, end: finishInstantSchema })
    .refine(({ start, end }) => {
      const span = Date.parse(end) - Date.parse(start);
      return span > 0 && span <= 31 * 86_400_000;
    }, "Expected an ordered forecast horizon of at most 31 days"),
  estimate: planEstimateSchema.optional(),
  replacing: z
    .strictObject({
      sessionId: id,
      activityId: id,
      digest: sha256,
      listId: id,
      taskId: id,
      before: nativeIntervalSchema,
    })
    .optional(),
});

export type FinishForecast = z.infer<typeof forecastSchema>;

export const finishRequestSchema = z.discriminatedUnion("action", [
  clockRequestSchema,
  z.strictObject({
    action: z.literal("inspect"),
    target: startupTarget,
    forecast: forecastSchema.optional(),
    sessionId: id.optional(),
    recentOffset: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    pendingOffset: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    taskOffset: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    taskOperationOffset: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    recordCursor: recordCursorSchema.optional(),
    taskId: id
      .describe(
        "Filter Task entries by exact ID. The Task count and freshness stay unfiltered.",
      )
      .optional(),
  }),
  z.strictObject({
    action: z.literal("resume"),
    target: targetSchema,
    sessionId: id,
    activityId: id,
    reconcileCreate: z
      .strictObject({
        digest: sha256,
        taskId: id,
        ownerRef: id,
      })
      .optional(),
  }),
  finishIntentSchema,
]);

export type Target = z.infer<typeof targetSchema>;
export type TaskEffect = z.infer<typeof taskEffectSchema>;
export type SessionRecord = z.infer<typeof sessionRecordSchema>;
export type FinishIntent = z.infer<typeof finishIntentSchema>;
export type FinishRequest = z.infer<typeof finishRequestSchema>;
export type StartupTarget = z.infer<typeof startupTarget>;
export type BoundFinishRequest =
  | Exclude<FinishRequest, { action: "inspect" }>
  | (Extract<FinishRequest, { action: "inspect" }> & { target: Target });

export type ClockRequest = z.infer<typeof clockRequestSchema>;

export function parseFinishRequest(value: unknown): FinishRequest {
  return finishRequestSchema.parse(value);
}

export function intentDigest(input: FinishIntent): string {
  const canonical = JSON.stringify(input, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([left], [right]) =>
            left < right ? -1 : left > right ? 1 : 0,
          ),
        )
      : value,
  );
  return createHash("sha256").update(canonical).digest("hex");
}
