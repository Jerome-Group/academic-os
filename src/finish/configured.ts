import { isDeepStrictEqual } from "node:util";
import { ZodError } from "zod";
import { sha256 } from "../checksum.js";
import { OperationalError } from "../operational-error.js";
import { resumePendingTaskTiming } from "../tasks/configured-task-timing.js";
import { definitionSha256, resolveFinishTarget } from "./finish-target.js";
import {
  configuredFinishTasks,
  type FinishTaskRequesters,
} from "./finish-tasks.js";
import { type Receipt, withFinishContinuation } from "./journal.js";
import { recordText } from "./record-evidence.js";
import {
  type BoundFinishRequest,
  parseFinishRequest,
  type Target,
} from "./request.js";
import { finishRequestErrorMessage } from "./request-schema.js";
import { type FinishReport, runFinish } from "./run-finish.js";

import { startContext } from "./start-context.js";
import { includesClockContinuation } from "./task-clock.js";

export type { FinishReport } from "./run-finish.js";

export async function runConfiguredFinish(input: {
  configPath: string;
  request: unknown;
  requesters?: FinishTaskRequesters;
  start?: boolean;
}): Promise<
  FinishReport & { workspace?: Awaited<ReturnType<typeof startContext>> }
> {
  const parsed = parseRequest(input.request);
  const expectedDefinition =
    "definitionSha256" in parsed.target
      ? parsed.target.definitionSha256
      : undefined;
  const cursor =
    input.start && parsed.action === "inspect" && parsed.recordCursor;
  if (
    (input.start || expectedDefinition) &&
    (!cursor || "meeting" in cursor !== "researchProject" in parsed.target)
  )
    throw new FinishRequestError(
      "Finish startup requires an inspect request with an exact work cursor for its target.",
    );
  const target = await resolveFinishTarget(input.configPath, parsed.target);
  const request: BoundFinishRequest = { ...parsed, target: target.identity };
  if (request.action === "resume") {
    const recovered = await resumePendingTaskTiming(
      input.configPath,
      target,
      request,
      input.requesters,
    );
    if (recovered) return recovered;
  }
  const report = await runFinish(
    request,
    target,
    input.configPath,
    configuredFinishTasks(
      request.target,
      target,
      input.configPath,
      input.requesters,
    ),
    expectedDefinition,
  );
  return cursor
    ? { ...report, workspace: await startContext(target.root, cursor, report) }
    : report;
}

function parseRequest(input: unknown) {
  try {
    return parseFinishRequest(input);
  } catch (error) {
    if (!(error instanceof ZodError)) throw error;
    throw new FinishRequestError(error);
  }
}

export class FinishRequestError extends OperationalError {
  constructor(error: ZodError | string) {
    super(
      "invalid-arguments",
      typeof error === "string" ? error : finishRequestErrorMessage(error),
    );
  }
}

type ContinuationInput = {
  configPath: string;
  target: Target;
  listId: string;
  occurrenceId: string;
  reconcileSurplus?: true;
};
type ContinuationAuthority = () => Promise<string | undefined>;

export function isConfiguredFinishContinuation(
  input: Omit<ContinuationInput, "reconcileSurplus">,
) {
  return withConfiguredFinishContinuation(
    input,
    async (authority) =>
      authority !== undefined && (await authority()) === undefined,
  );
}

export async function withConfiguredFinishContinuation<T>(
  input: ContinuationInput,
  run: (authority?: ContinuationAuthority, reconcileOnly?: true) => Promise<T>,
) {
  if (!/^finish-clock:[a-f0-9]{64}$/u.test(input.occurrenceId)) return run();
  const selected = await resolveFinishTarget(input.configPath, input.target);
  if (!selected.active || !selected.writable) return run();
  const isCurrent = (receipt: Receipt) =>
    includesClockContinuation(receipt, input.occurrenceId);
  return withFinishContinuation(
    selected.stateRoot,
    input.target,
    input.listId,
    (receipt) =>
      isCurrent(receipt) ||
      (input.reconcileSurplus === true &&
        !receipt.clockOverlaps?.actual &&
        !receipt.clockIdentities?.conflict &&
        receipt.plannedSurplus?.some(
          ({ occurrenceId }) => occurrenceId === input.occurrenceId,
        ) === true),
    async (parent) => {
      if (!parent) return run();
      const expected = parent.intent.definitionSha256;
      const record = parent.record;
      if (
        (await definitionSha256(selected)) !== expected ||
        !(await parentRecordMatches(selected.root, record))
      )
        return run();
      async function recheck() {
        const current = await resolveFinishTarget(
          input.configPath,
          input.target,
        );
        if (
          !isDeepStrictEqual(
            [
              current.root,
              current.stateRoot,
              current.active,
              current.writable,
              current.config.tasks,
            ],
            [
              selected.root,
              selected.stateRoot,
              selected.active,
              selected.writable,
              selected.config.tasks,
            ],
          )
        )
          return "target-configuration-changed";
        if ((await definitionSha256(current)) !== expected)
          return "definition-changed";
        if (!(await parentRecordMatches(current.root, record)))
          return "record-drift";
      }
      return run(recheck, isCurrent(parent) ? undefined : true);
    },
  );
}

async function parentRecordMatches(root: string, record: Receipt["record"]) {
  if (!record) return true;
  try {
    return sha256(await recordText(root, record.path)) === record.sha256;
  } catch {
    return false;
  }
}
