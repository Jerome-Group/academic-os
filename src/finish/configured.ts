import { isDeepStrictEqual } from "node:util";
import { ZodError } from "zod";
import { OperationalError } from "../operational-error.js";
import { resumePendingTaskTiming } from "../tasks/configured-task-timing.js";
import { definitionSha256, resolveFinishTarget } from "./finish-target.js";
import {
  configuredFinishTasks,
  type FinishTaskRequesters,
} from "./finish-tasks.js";
import { withFinishContinuation } from "./journal.js";
import { parseFinishRequest, type Target } from "./request.js";
import { finishRequestErrorMessage } from "./request-schema.js";
import { type FinishReport, runFinish } from "./run-finish.js";

import { includesClockContinuation } from "./task-clock.js";

export type { FinishReport } from "./run-finish.js";

export async function runConfiguredFinish(input: {
  configPath: string;
  request: unknown;
  requesters?: FinishTaskRequesters;
}): Promise<FinishReport> {
  const request = parseRequest(input.request);
  const target = await resolveFinishTarget(input.configPath, request.target);
  if (request.action === "resume") {
    const recovered = await resumePendingTaskTiming(
      input.configPath,
      target,
      request,
      input.requesters,
    );
    if (recovered) return recovered;
  }
  return runFinish(
    request,
    target,
    input.configPath,
    configuredFinishTasks(
      request.target,
      target,
      input.configPath,
      input.requesters,
    ),
  );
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
  constructor(error: ZodError) {
    super("invalid-arguments", finishRequestErrorMessage(error));
  }
}

type ContinuationInput = {
  configPath: string;
  target: Target;
  listId: string;
  occurrenceId: string;
};
type ContinuationAuthority = () => Promise<string | undefined>;

export function isConfiguredFinishContinuation(input: ContinuationInput) {
  return withConfiguredFinishContinuation(
    input,
    async (authority) =>
      authority !== undefined && (await authority()) === undefined,
  );
}

export async function withConfiguredFinishContinuation<T>(
  input: ContinuationInput,
  run: (authority?: ContinuationAuthority) => Promise<T>,
) {
  if (!/^finish-clock:[a-f0-9]{64}$/u.test(input.occurrenceId)) return run();
  const selected = await resolveFinishTarget(input.configPath, input.target);
  if (!selected.active || !selected.writable) return run();
  return withFinishContinuation(
    selected.stateRoot,
    input.target,
    input.listId,
    (receipt) => includesClockContinuation(receipt, input.occurrenceId),
    async (parent) => {
      if (!parent) return run();
      const expected = parent.intent.definitionSha256;
      if ((await definitionSha256(selected)) !== expected) return run();
      return run(async () => {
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
      });
    },
  );
}
