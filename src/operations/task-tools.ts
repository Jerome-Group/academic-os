import { OperationalError } from "../operational-error.js";
import type {
  ApplyDirectTaskOperation,
  DirectTaskOptions,
} from "../tasks/direct-task-operation.js";
import {
  isDoDate,
  type ResearchTaskProvenance,
  readTaskRegister,
  readTaskTargetRegister,
  type TaskOperation,
  type TaskProvenance,
  type TaskRefreshReader,
  type TaskRefreshTarget,
  type TaskRegisterTarget,
} from "../tasks/index.js";
import { moduleTaskRegisterTarget } from "../tasks/refresh-task-registers.js";
import { parseTaskCreateReconciliation } from "../tasks/task-execution-plan.js";
import { parseTaskTiming } from "../tasks/task-timing.js";
import { parseTransportJson } from "./parse-transport-json.js";
import type {
  OperationTool,
  OperationToolField,
  OperationToolResult,
} from "./types.js";

export interface TaskToolPort {
  target(module: { semester: string; module: string }): TaskRefreshTarget;
  researchProjectTarget?(key: string): TaskRegisterTarget;
  apply: ApplyDirectTaskOperation;
  reader: TaskRefreshReader;
}

const moduleFields: OperationToolField[] = [
  {
    name: "semester",
    description:
      "The semester the module runs in, as the configuration names it.",
    required: true,
  },
  {
    name: "module",
    description: "The module code.",
    required: true,
  },
];

const researchProjectFields: OperationToolField[] = [
  {
    name: "research_project",
    description: "The research project's stable configuration key.",
    required: true,
  },
];

const taskField: OperationToolField = {
  name: "task_id",
  description:
    "The Google task ID, as the Task register holds it. Read the register first and supply one exact scoped ID.",
  required: true,
};

const registerTaskField: OperationToolField = {
  name: "task_id",
  description:
    "Return rows for this exact Task ID. Omit to return all rows. The pull and register counts always cover the entire target.",
};

const doDateField: OperationToolField = {
  name: "do_date",
  description:
    "The day the work is planned, as YYYY-MM-DD. It is never a deadline and never carries a time.",
};

export const timingField: OperationToolField = {
  name: "timing_json",
  description:
    "Optional JSON with Finish activity kind, workload and plan for scheduling, or actual effort when completing. Follow the native clock receipt in signed-in Chrome on the authorized Mac mini.",
};

export const reconcileCreateField: OperationToolField = {
  name: "reconcile_create_json",
  description:
    "After an unknown POST, supply the confirmed exact Task ID and owner evidence reference as taskId and ownerRef. Repeat the original create arguments. Recovery sends no new create.",
};

export function parseCreateEvidence(value: string | undefined) {
  if (value === undefined) return undefined;
  try {
    return parseTaskCreateReconciliation(
      parseTransportJson(Buffer.from(value)),
    );
  } catch {
    throw new OperationalError(
      "invalid-arguments",
      "reconcile_create_json must contain the exact taskId and ownerRef.",
    );
  }
}

const sourceOccurrenceField: OperationToolField = {
  name: "source_occurrence_id",
  description:
    "Stable source ID for this exact occurrence of work. Reuse it and the original fields on retry.",
  required: true,
};

export const operationIdField: OperationToolField = {
  name: "operation_id",
  description:
    "Optional caller-chosen ID for a fresh requested change with previously used fields. Repeat the original arguments verbatim on retry.",
};

const notesField: OperationToolField = {
  name: "notes",
  description: "The task's notes, as they read on the phone.",
};

export function createTaskTools(port: TaskToolPort): OperationTool[] {
  const moduleTools: OperationTool[] = [
    {
      name: "tasks_create",
      title: "Create a task",
      description:
        "Create one scheduled Task for an exact Module work occurrence and verify its live identity and register.",
      fields: [
        ...moduleFields,
        {
          name: "title",
          description: "The task title, as it reads on the phone.",
          required: true,
        },
        doDateField,
        timingField,
        sourceOccurrenceField,
        reconcileCreateField,
        notesField,
        {
          name: "assessment",
          description:
            "Provenance Google never sees: the assessment this task belongs to.",
        },
        {
          name: "source",
          description:
            "Provenance Google never sees: the source item this task came from.",
        },
        {
          name: "milestone",
          description:
            "Provenance Google never sees: the Calendar milestone this task relates to.",
        },
      ],
      call: async (values) =>
        await operate(port, values, {
          name: "create",
          title: required(values, "title"),
          ...optionalDoDate(values),
          ...optional(values, "notes"),
          ...moduleProvenance(values),
        }),
    },
    {
      name: "tasks_change",
      title: "Change a task",
      description:
        "Change an open Module Task and verify the result in the live list and register. Repeat the original arguments verbatim on retry.",
      fields: [
        ...moduleFields,
        taskField,
        operationIdField,
        timingField,
        { name: "title", description: "The new task title." },
        doDateField,
        notesField,
        ...moduleProvenanceKeys.map((name) => ({
          name,
          description: `Update local ${name} provenance; omitted keys are preserved.`,
        })),
      ],
      call: async (values) => {
        const change = {
          ...optional(values, "title"),
          ...optionalDoDate(values),
          ...optional(values, "notes"),
          ...moduleProvenance(values),
        };
        if (
          Object.keys(change).length === 0 &&
          !parseTaskTiming(values.get("timing_json"))?.plan
        ) {
          throw new OperationalError(
            "invalid-arguments",
            "tasks_change takes a title, do_date, notes, provenance or timing_json plan.",
          );
        }
        return await operate(port, values, {
          name: "change",
          taskId: required(values, "task_id"),
          ...change,
        });
      },
    },
    {
      name: "tasks_complete",
      title: "Complete a task",
      description:
        "After the scoped work is finished, verify completion of the exact Module Task and its register. Reuse the same Task ID when reconciling.",
      fields: [...moduleFields, taskField, timingField],
      call: async (values) =>
        await operate(port, values, {
          name: "complete",
          taskId: required(values, "task_id"),
        }),
    },
    {
      name: "tasks_read_register",
      title: "Read a module's Task register",
      description:
        "Pull a module's live task list into its Task register and return the register's rows with their provenance. Reading pulls first: the live list is the authority, and a list that cannot be reached reads stale.",
      fields: [...moduleFields, registerTaskField],
      call: async (values) => {
        const report = await readTaskRegister({
          taskId: values.get("task_id"),
          target: port.target(moduleOf(values)),
          reader: port.reader,
        });
        return { report, failed: report.outcome !== "read" };
      },
    },
  ];
  const researchProjectTarget = port.researchProjectTarget;
  return researchProjectTarget === undefined
    ? moduleTools
    : [
        ...moduleTools,
        ...createResearchProjectTaskTools({
          ...port,
          researchProjectTarget,
        }),
      ];
}

function createResearchProjectTaskTools(
  port: TaskToolPort & {
    researchProjectTarget(key: string): TaskRegisterTarget;
  },
): OperationTool[] {
  return [
    {
      name: "research_tasks_create",
      title: "Create a research-project task",
      description:
        "Create one scheduled Task for an exact Research work occurrence and verify its live identity and register.",
      fields: [
        ...researchProjectFields,
        {
          name: "title",
          description: "The task title, as it reads on the phone.",
          required: true,
        },
        doDateField,
        timingField,
        sourceOccurrenceField,
        reconcileCreateField,
        notesField,
        {
          name: "assessment",
          description:
            "Provenance Google never sees: the assessment this task belongs to.",
        },
        {
          name: "source",
          description:
            "Provenance Google never sees: the source this task came from.",
        },
        {
          name: "milestone",
          description:
            "Provenance Google never sees: the Calendar milestone this task relates to.",
        },
        {
          name: "claim",
          description:
            "Provenance Google never sees: the research claim this task advances.",
        },
        {
          name: "meeting",
          description:
            "Provenance Google never sees: the supervisor meeting this task follows from.",
        },
        {
          name: "deliverable",
          description:
            "Provenance Google never sees: the research deliverable this task advances.",
        },
      ],
      call: async (values) =>
        await operateResearchProject(port, values, {
          name: "create",
          title: required(values, "title"),
          ...optionalDoDate(values),
          ...optional(values, "notes"),
          ...researchProvenance(values),
        }),
    },
    {
      name: "research_tasks_change",
      title: "Change a research-project task",
      description:
        "Change an open Research Task and verify the result in the live list and register. Repeat the original arguments verbatim on retry.",
      fields: [
        ...researchProjectFields,
        taskField,
        operationIdField,
        timingField,
        { name: "title", description: "The new task title." },
        doDateField,
        notesField,
        ...researchProvenanceKeys.map((name) => ({
          name,
          description: `Update local ${name} provenance; omitted keys are preserved.`,
        })),
      ],
      call: async (values) => {
        const change = {
          ...optional(values, "title"),
          ...optionalDoDate(values),
          ...optional(values, "notes"),
          ...researchProvenance(values),
        };
        if (
          Object.keys(change).length === 0 &&
          !parseTaskTiming(values.get("timing_json"))?.plan
        ) {
          throw new OperationalError(
            "invalid-arguments",
            "research_tasks_change takes a title, do_date, notes, provenance or timing_json plan.",
          );
        }
        return await operateResearchProject(port, values, {
          name: "change",
          taskId: required(values, "task_id"),
          ...change,
        });
      },
    },
    {
      name: "research_tasks_complete",
      title: "Complete a research-project task",
      description:
        "After the scoped work is finished, verify completion of the exact Research Task and its register. Reuse the same Task ID when reconciling.",
      fields: [...researchProjectFields, taskField, timingField],
      call: async (values) =>
        await operateResearchProject(port, values, {
          name: "complete",
          taskId: required(values, "task_id"),
        }),
    },
    {
      name: "research_tasks_read_register",
      title: "Read a research project's Task register",
      description:
        "Pull a research project's live task list into its Task register and return rows with their provenance.",
      fields: [...researchProjectFields, registerTaskField],
      call: async (values) => {
        const report = await readTaskTargetRegister({
          taskId: values.get("task_id"),
          target: port.researchProjectTarget(
            required(values, "research_project"),
          ),
          reader: port.reader,
        });
        return { report, failed: report.outcome !== "read" };
      },
    },
  ];
}

async function operate(
  port: TaskToolPort,
  values: ReadonlyMap<string, string>,
  operation: TaskOperation,
): Promise<OperationToolResult> {
  const module = moduleOf(values);
  const target = moduleTaskRegisterTarget(port.target(module));
  const report = await port.apply({
    target,
    operation,
    options: directOptions(values, operation),
  });
  return {
    report: { ...report, command: `tasks ${operation.name}`, module },
    failed: report.outcome !== "applied" || !report.registerFresh,
  };
}

async function operateResearchProject(
  port: TaskToolPort & {
    researchProjectTarget(key: string): TaskRegisterTarget;
  },
  values: ReadonlyMap<string, string>,
  operation: TaskOperation,
): Promise<OperationToolResult> {
  const target = port.researchProjectTarget(
    required(values, "research_project"),
  );
  const report = await port.apply({
    target,
    operation,
    options: directOptions(values, operation),
  });
  return {
    report: {
      ...report,
      command: `tasks ${operation.name}`,
      target: target.identity,
    },
    failed: report.outcome !== "applied" || !report.registerFresh,
  };
}

function directOptions(
  values: ReadonlyMap<string, string>,
  operation: TaskOperation,
): DirectTaskOptions {
  const timing = parseTaskTiming(values.get("timing_json"));
  const operationId = values.get("operation_id");
  const reconcileCreate = parseCreateEvidence(
    values.get(reconcileCreateField.name),
  );
  return {
    ...(reconcileCreate && { reconcileCreate }),
    ...(operation.name === "create" && {
      sourceOccurrenceId: required(values, "source_occurrence_id"),
    }),
    ...(operationId !== undefined && { operationId }),
    ...(timing && { timing }),
  };
}

function moduleOf(values: ReadonlyMap<string, string>): {
  semester: string;
  module: string;
} {
  return {
    semester: required(values, "semester"),
    module: required(values, "module"),
  };
}

function required(values: ReadonlyMap<string, string>, name: string): string {
  const value = values.get(name);
  if (value === undefined) {
    throw new OperationalError("invalid-arguments", `${name} is required.`);
  }
  return value;
}

function optional(
  values: ReadonlyMap<string, string>,
  name: "title" | "notes",
): Record<string, string> {
  const value = values.get(name);
  return value === undefined ? {} : { [name]: value };
}

// A Do-date carrying a time is refused rather than truncated: Google discards the time half, so
// accepting one would silently agree to a deadline the register cannot hold.
function optionalDoDate(values: ReadonlyMap<string, string>): {
  doDate?: string;
} {
  const value = values.get("do_date");
  if (value === undefined) return {};
  if (!isDoDate(value)) {
    throw new OperationalError(
      "invalid-arguments",
      "A do-date is a date with no time: YYYY-MM-DD.",
    );
  }
  return { doDate: value };
}

const moduleProvenanceKeys = ["assessment", "source", "milestone"] as const;

const researchProvenanceKeys = [
  ...moduleProvenanceKeys,
  "claim",
  "meeting",
  "deliverable",
] as const;

function moduleProvenance(values: ReadonlyMap<string, string>): {
  provenance?: TaskProvenance;
} {
  const provenance: TaskProvenance = {};
  for (const key of moduleProvenanceKeys) {
    const value = values.get(key);
    if (value !== undefined) provenance[key] = value;
  }
  return Object.keys(provenance).length === 0 ? {} : { provenance };
}

function researchProvenance(values: ReadonlyMap<string, string>): {
  provenance?: ResearchTaskProvenance;
} {
  const provenance: ResearchTaskProvenance = {};
  for (const key of researchProvenanceKeys) {
    const value = values.get(key);
    if (value !== undefined) provenance[key] = value;
  }
  return Object.keys(provenance).length === 0 ? {} : { provenance };
}
