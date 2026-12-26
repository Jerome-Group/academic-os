import { OperationalError } from "../operational-error.js";

export function taskFailure(
  error: unknown,
  fallbackMessage: string,
): { code: string; message: string } {
  const operationalError =
    error instanceof OperationalError
      ? error
      : new OperationalError("operational-failure", fallbackMessage);
  return { code: operationalError.code, message: operationalError.message };
}

export class TaskReadbackConflictError extends Error {}

export function definitiveTaskProviderRejection(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const value = error as { code?: unknown; response?: { status?: unknown } };
  const status = value.response?.status ?? value.code;
  return (
    typeof status === "number" &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    status !== 429
  );
}
