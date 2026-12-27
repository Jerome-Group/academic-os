import {
  classifyFinalTask,
  type FinalPaper,
  finalAssessmentDirectory,
  matchFinalPapers,
  parseFinalStudyRequest,
  readFinalPapers,
  verifyFinalSources,
} from "../learning-materials/final-papers.js";
import {
  type FinalStudyRecord,
  readFinalStudyRecords,
} from "../learning-materials/final-review-records.js";
import { OperationalError } from "../operational-error.js";
import {
  readTaskRegister,
  type TaskOperation,
  type TaskRefreshTarget,
  type TaskRegisterEntry,
  type TaskTargetRefreshReport,
} from "../tasks/index.js";
import { moduleTaskRegisterTarget } from "../tasks/refresh-task-registers.js";
import { taskRegisterGeneration } from "../tasks/task-refresh-receipt.js";
import { parseTaskTiming, taskTimingOperation } from "../tasks/task-timing.js";
import {
  operationIdField,
  type TaskToolPort,
  timingField,
} from "./task-tools.js";
import type { OperationTool } from "./types.js";

type FinalMode = ReturnType<typeof parseFinalStudyRequest>["mode"];
type IdentifiedTask = TaskRegisterEntry & { taskId: string };
type FinalTask = IdentifiedTask & { mode: FinalMode };
type UnresolvedFinalTask = IdentifiedTask & {
  mode?: FinalMode;
  conflictingTitle?: true;
};
type WriteAction = "switch" | "complete-review";

export function finalStudyTool(
  port: TaskToolPort,
  moduleRoot: (target: TaskRefreshTarget) => Promise<string>,
): OperationTool {
  return {
    name: "tasks_final_study",
    title: "Resolve past final study",
    description:
      "Resolve a past final in the Module question inventory. Inspect first. Switch one open Task only on the latest explicit acceptance. Complete a review only after an explicitly finished session covering the selected paper and exact Task ID. Reuse the same Task ID on retry.",
    fields: [
      {
        name: "semester",
        description: "Configured semester key.",
        required: true,
      },
      {
        name: "module",
        description: "Current Module code, even for a historical paper.",
        required: true,
      },
      {
        name: "request",
        description:
          "Paper title, exact question path, or a review request such as review XX1234 21/22.",
        required: true,
      },
      {
        name: "action",
        description: "inspect, switch, or complete-review.",
        required: true,
      },
      {
        name: "task_id",
        description:
          "Exact task ID selected from inspect. Required for switch and complete-review.",
      },
      operationIdField,
      timingField,
    ],
    call: async (values) => {
      const action = values.get("action");
      const request = values.get("request");
      const semester = values.get("semester");
      const module = values.get("module");
      const taskId = values.get("task_id");
      const operationId = values.get("operation_id");
      const timing = parseTaskTiming(values.get("timing_json"));
      if (timing && action === "inspect")
        throw new OperationalError(
          "invalid-arguments",
          "Only switch and complete-review accept Task timing.",
        );
      if (operationId !== undefined && action !== "switch")
        throw new OperationalError(
          "invalid-arguments",
          "operation_id is available for an explicitly accepted switch.",
        );
      if (
        !request ||
        !semester ||
        !module ||
        (action !== "inspect" &&
          action !== "switch" &&
          action !== "complete-review") ||
        (action !== "inspect" && !taskId)
      )
        throw new OperationalError(
          "invalid-arguments",
          "Name a Module, paper and action. Writes require an exact task ID.",
        );
      const study = parseFinalStudyRequest(request);
      if (action === "complete-review" && study.mode !== "review")
        throw new OperationalError(
          "invalid-arguments",
          "Complete-review requires an explicit review request.",
        );
      if (taskId && action !== "inspect")
        taskTimingOperation(
          { name: action === "switch" ? "change" : "complete", taskId },
          timing,
        );
      const target = port.target({ semester, module });
      const root = await moduleRoot(target);
      const papers = await readFinalPapers(root, target.module);
      const matches = matchFinalPapers(papers, study.name);
      const [paper] = matches;
      if (!paper)
        throw new OperationalError(
          "missing-target",
          "No curated final questions match the request.",
        );
      if (matches.length > 1)
        throw new OperationalError(
          "ambiguous-target",
          `Choose an exact question file: ${matches.map(({ questions }) => questions).join(", ")}.`,
        );
      const sources = await verifyFinalSources(root, paper);
      const reviews = await readFinalStudyRecords(
        root,
        paper.questions,
        papers,
      );
      const snapshot = await readTaskRegister({ target, reader: port.reader });
      const head = { paper: paper.title, mode: study.mode, sources };
      const observed = finalObservation(snapshot.register, paper.questions);
      if (snapshot.outcome !== "read" || observed === undefined)
        return {
          failed: true,
          report: { ...head, outcome: "stale", register: snapshot.register },
        };

      const entry = finalRegisterEntry(
        papers,
        paper,
        snapshot.tasks,
        reviews,
        observed.listId,
      );
      if (action === "inspect")
        return { failed: false, report: { ...head, outcome: "read", entry } };

      const { task, operations } = planFinalTaskWrite({
        entry,
        action,
        taskId,
        exactPaper: study.name === paper.questions,
        mode: study.mode,
      });
      const registerTarget = moduleTaskRegisterTarget(target);
      let latest = observed;
      let clock: Awaited<ReturnType<TaskToolPort["apply"]>>["timing"];
      for (const operation of operations) {
        const result = await port.apply({
          target: registerTarget,
          operation,
          options: {
            ...(operationId !== undefined && { operationId }),
            ...(timing &&
              (action === "switch" || operation.name === "complete") && {
                timing,
              }),
          },
          finalStudy: latest,
        });
        const verified = result.register
          ? finalObservation(result.register, paper.questions)
          : result.timing?.task?.taskId === task.taskId &&
              result.timing.task.listId === latest.listId
            ? latest
            : undefined;
        if (
          result.outcome !== "applied" ||
          !result.registerFresh ||
          verified === undefined ||
          result.taskId !== task.taskId ||
          verified.listId !== observed.listId
        )
          return {
            failed: true,
            report: {
              ...head,
              outcome:
                result.outcome === "conflict" || result.outcome === "pending"
                  ? result.outcome
                  : "unverified",
              taskId: task.taskId,
              operation: result,
            },
          };
        latest = verified;
        clock = result.timing;
      }
      const register = await target.registerStore.read().catch(() => undefined);
      if (
        register === undefined ||
        register.listId !== latest.listId ||
        taskRegisterGeneration(register) !== latest.registerGeneration
      )
        return {
          failed: true,
          report: {
            ...head,
            outcome: "unverified",
            taskId: task.taskId,
            code: "local-recording-unverified",
          },
        };
      const refreshed = finalRegisterEntry(
        papers,
        paper,
        register.tasks,
        reviews,
        observed.listId,
      );
      const row = refreshed.tasks.find((entry) => entry.taskId === task.taskId);
      const expectedStatus =
        action === "complete-review" ? "completed" : "open";
      const verified =
        row?.status === expectedStatus &&
        row.mode === study.mode &&
        (row.provenance?.assessment === paper.questions ||
          (action === "complete-review" &&
            row.provenance?.assessment === undefined &&
            refreshed.reviewRecords.some(
              ({ taskId }) => taskId === row.taskId,
            )));
      return {
        failed: !verified,
        report: {
          ...head,
          entry: refreshed,
          ...(clock && { timing: clock }),
          taskId: task.taskId,
          outcome: !verified
            ? "unverified"
            : task.status === "completed"
              ? "already-completed"
              : "applied",
        },
      };
    },
  };
}

function planFinalTaskWrite(input: {
  entry: ReturnType<typeof finalRegisterEntry>;
  action: WriteAction;
  taskId: string | undefined;
  exactPaper: boolean;
  mode: FinalMode;
}): { task: IdentifiedTask; operations: TaskOperation[] } {
  const { entry, action, taskId, exactPaper, mode } = input;
  const current = entry.tasks.find((row) => row.taskId === taskId);
  const unclear = exactPaper
    ? entry.unresolved.find(
        (row) => row.taskId === taskId && !row.conflictingTitle,
      )
    : undefined;
  const task = current ?? unclear;
  if (!task || task.status === "cancelled")
    throw new OperationalError(
      "invalid-target",
      "The selected task does not identify this paper on the fresh list. Use the exact question file to resolve ambiguity.",
    );
  if (
    action === "switch" &&
    (task.status === "completed" ||
      entry.reviewRecords.some((record) => record.taskId === taskId))
  )
    throw new OperationalError(
      "invalid-target",
      "Finished work keeps its existing mode and history.",
    );
  const observedMode = current?.mode ?? unclear?.mode;
  if (
    action === "complete-review" &&
    (observedMode !== "review" ||
      (task.provenance?.assessment !== undefined &&
        task.provenance.assessment !== entry.assessment))
  )
    throw new OperationalError(
      "invalid-target",
      "Only the selected Final Review task can be completed. Resolve unclear titles with an accepted switch first.",
    );
  if (
    action === "complete-review" &&
    !entry.reviewRecords.some((record) => record.taskId === taskId)
  )
    throw new OperationalError(
      "missing-target",
      "Record the explicitly finished Final Review against this paper and task ID before closing the task.",
    );
  const needsTitle = action === "switch" && observedMode !== mode;
  if (
    needsTitle &&
    (entry.tasks.some((row) => row.status === "open" && row.mode === mode) ||
      entry.unresolved.some(
        (row) => row.taskId !== taskId && row.status === "open",
      ))
  )
    throw new OperationalError(
      "ambiguous-target",
      "An open task already matches or could match this paper. Resolve it before switching modes.",
    );
  const operations: TaskOperation[] = [];
  if (
    action === "switch" ||
    (task.status === "open" && task.provenance?.assessment !== entry.assessment)
  ) {
    operations.push({
      name: "change",
      taskId: task.taskId,
      ...(action === "switch"
        ? {
            title: needsTitle
              ? mode === "review"
                ? `${entry.title} Review`
                : entry.title
              : task.title,
          }
        : {}),
      provenance: { assessment: entry.assessment },
    });
  }
  if (action === "complete-review")
    operations.push({ name: "complete", taskId: task.taskId });
  return { task, operations };
}

function finalObservation(
  report: Pick<
    TaskTargetRefreshReport,
    "freshness" | "listId" | "providerSnapshot" | "generation"
  >,
  assessment: string,
) {
  if (
    report.freshness !== "fresh" ||
    report.listId === null ||
    report.providerSnapshot === undefined ||
    report.generation === undefined
  )
    return undefined;
  return {
    assessment,
    listId: report.listId,
    providerSnapshot: report.providerSnapshot,
    registerGeneration: report.generation,
  };
}

function finalRegisterEntry(
  papers: readonly FinalPaper[],
  paper: FinalPaper,
  rows: readonly TaskRegisterEntry[],
  studyRecords: readonly FinalStudyRecord[],
  listId: string,
) {
  const tasks: FinalTask[] = [];
  const unresolved: UnresolvedFinalTask[] = [];
  const validAttemptTaskIds = new Set<string>();
  for (const row of rows) {
    if (!row.taskId) continue;
    const task = { ...row, taskId: row.taskId };
    const assessment = row.provenance?.assessment;
    const binding = assessment?.startsWith(`${finalAssessmentDirectory}/`)
      ? assessment
      : undefined;
    const { match, mode } = classifyFinalTask(
      papers,
      paper,
      row.title,
      binding,
    );
    if (match === "matched") {
      tasks.push({ ...task, mode });
      if (
        mode === "attempt" &&
        row.status !== "cancelled" &&
        (assessment === undefined || assessment === paper.questions)
      )
        validAttemptTaskIds.add(task.taskId);
    } else if (match === "ambiguous") {
      unresolved.push({ ...task, mode });
    } else if (match === "conflict") {
      unresolved.push({ ...task, conflictingTitle: true });
    } else if (match === "unlabeled") {
      unresolved.push(task);
    }
  }
  const validReviewTaskIds = new Set(
    [
      ...tasks.filter(({ mode }) => mode === "review"),
      ...unresolved.filter(({ mode }) => mode === "review"),
    ].map(({ taskId }) => taskId),
  );
  const scopedStudyRecords = studyRecords.map<FinalStudyRecord>((record) => {
    const { taskId, taskListId, ...work } = record;
    if (record.studyEvidence === "reviewed") {
      return taskId &&
        validReviewTaskIds.has(taskId) &&
        (taskListId === undefined || taskListId === listId)
        ? record
        : work;
    }
    if (record.studyEvidence === "attempted") {
      return taskId && taskListId === listId && validAttemptTaskIds.has(taskId)
        ? record
        : work;
    }
    return record;
  });
  const reviewRecords = scopedStudyRecords.flatMap(
    ({ path, taskId, studyEvidence }) =>
      studyEvidence === "reviewed" ? [{ path, ...(taskId && { taskId }) }] : [],
  );
  const reviewed = reviewRecords.length > 0;
  const attempted = studyRecords.some(
    ({ studyEvidence }) => studyEvidence === "attempted",
  );
  const attemptTaskCompleted = tasks.some(
    (row) => row.status === "completed" && row.mode === "attempt",
  );
  return {
    title: paper.title,
    assessment: paper.questions,
    covered: reviewed || attempted,
    reviewed,
    attempted,
    studyRecords: scopedStudyRecords,
    reviewRecords,
    retirements: tasks.flatMap(({ taskId, mode, status }) =>
      studyRecords
        .filter(
          (record) =>
            record.retirement &&
            record.taskId === taskId &&
            record.taskListId === listId &&
            record.mode === mode,
        )
        .map((record) => ({ ...record, taskStatus: status })),
    ),
    attemptTaskCompleted,
    tasks,
    unresolved,
  };
}
