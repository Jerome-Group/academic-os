import type { ModulePassOutcome, RoutineFailure } from "./types.js";

export function routineFailure(
  error: unknown,
  fallbackCode: string,
): RoutineFailure {
  if (error instanceof Error && "code" in error) {
    return { code: String(error.code), message: error.message };
  }
  return {
    code: fallbackCode,
    message: error instanceof Error ? error.message : String(error),
  };
}

export function failedModulePass(
  error: unknown,
  fallbackCode: string,
): ModulePassOutcome {
  return {
    maintenance: [],
    curated: [],
    rederived: [],
    superseded: [],
    withdrawn: [],
    parked: [],
    docWrites: [],
    failures: [routineFailure(error, fallbackCode)],
    noted: [],
  };
}
