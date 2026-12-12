export interface ControlDiagnostic {
  readonly code: string;
  readonly path: string;
  readonly pointer: string;
  readonly message: string;
  readonly remediation: string;
}

export function diagnostic(
  code: string,
  path: string,
  message: string,
  remediation: string,
  pointer = "",
): ControlDiagnostic {
  return { code, path, pointer, message, remediation };
}
