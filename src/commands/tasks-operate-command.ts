import type { TaskOperationName } from "../tasks/types.js";

export const retiredTaskOperations = [
  "create",
  "change",
  "complete",
  "cancel",
] as const satisfies readonly TaskOperationName[];

export function retiredTaskOperationMessage(name: TaskOperationName): string {
  return name === "complete"
    ? "Read the exact Task register and use the direct Operations completion tool after Owner confirmation."
    : "Read tasks refresh, then submit a versioned immutable plan with tasks apply-plan --config <path> --plan <path>.";
}

export function isTaskOperation(
  value: string | undefined,
): value is TaskOperationName {
  return retiredTaskOperations.some((operation) => operation === value);
}

export async function runTasksOperateCommand(
  name: TaskOperationName,
  _arguments: string[],
  json: boolean,
): Promise<void> {
  const report = {
    schemaVersion: 1,
    command: `tasks ${name}`,
    outcome: "conflict",
    code: "exact-plan-required",
    message: retiredTaskOperationMessage(name),
  };
  process.stdout.write(
    json ? `${JSON.stringify(report, null, 2)}\n` : `${report.message}\n`,
  );
  process.exitCode = 2;
}
