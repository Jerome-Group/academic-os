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
