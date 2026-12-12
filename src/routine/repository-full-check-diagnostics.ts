import { constants } from "node:fs";
import { open, writeFile } from "node:fs/promises";
import { digestProcessDiagnostics } from "../capabilities/checks.js";
import { isRecord } from "../conformance/value-shape.js";

const maximumReportBytes = 16 * 1024 * 1024;

export async function retainFullCheckDiagnostics(
  path: string,
  destination: string,
  publicOutput: string,
): Promise<{ complete: boolean; interrupted: boolean; summary: string }> {
  const unavailable = {
    complete: false,
    interrupted: false,
    summary: publicOutput,
  };
  try {
    const bytes = await readPrivateReport(path);
    const report: unknown = JSON.parse(bytes.toString("utf8"));
    if (
      !isRecord(report) ||
      report.schemaVersion !== 1 ||
      report.profile !== "full" ||
      report.outcome !== "failed" ||
      !Array.isArray(report.checks)
    )
      return unavailable;
    const checks: Record<string, unknown>[] = [];
    const failures: string[] = [];
    let complete = true;
    let interrupted = false;
    for (const check of report.checks) {
      if (!isRecord(check) || typeof check.action !== "string")
        return unavailable;
      const { privateDiagnostics, ...status } = check;
      checks.push(status);
      if (
        !isRecord(privateDiagnostics) ||
        Object.keys(privateDiagnostics).length !== 3 ||
        typeof privateDiagnostics.stdout !== "string" ||
        typeof privateDiagnostics.stderr !== "string" ||
        typeof privateDiagnostics.truncated !== "boolean"
      )
        return unavailable;
      const { stdout, stderr, truncated } = privateDiagnostics;
      if (
        digestProcessDiagnostics({ stdout, stderr, truncated }) !==
        status.privateDiagnosticsSha256
      )
        return unavailable;
      if (status.outcome === "passed" && status.exitCode === 0) continue;
      if (
        status.outcome !== "failed" ||
        typeof status.exitCode !== "number" ||
        status.exitCode <= 0
      )
        interrupted = true;
      if (truncated) complete = false;
      const output = `${stdout}\n${stderr}`;
      const failedTests = Array.from(
        output.matchAll(
          /^[ \t]*(?:not ok \d+ - |✖ (?!failing tests:))([^\r\n]+)/gmu,
        ),
        ([, failure]) => failure,
      );
      failures.push(
        `${check.action} (${status.outcome})\n${failedTests.length > 0 ? failedTests.join("\n") : output}`,
      );
    }
    const observed: unknown = JSON.parse(
      publicOutput.slice(publicOutput.indexOf("\n{") + 1),
    );
    if (JSON.stringify({ ...report, checks }) !== JSON.stringify(observed))
      return unavailable;
    const canonicalReport = Buffer.from(`${JSON.stringify(report, null, 2)}\n`);
    if (!bytes.equals(canonicalReport)) return unavailable;
    await writeFile(destination, canonicalReport, { flag: "wx", mode: 0o600 });
    return {
      complete: complete && failures.length > 0,
      interrupted,
      summary: failures.length === 0 ? publicOutput : failures.join("\n"),
    };
  } catch {
    return unavailable;
  }
}

async function readPrivateReport(path: string): Promise<Buffer> {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const info = await file.stat();
    if (
      !info.isFile() ||
      info.nlink !== 1 ||
      info.uid !== process.getuid?.() ||
      (info.mode & 0o777) !== 0o600 ||
      info.size > maximumReportBytes
    )
      throw new Error("Unsafe Full verification report.");
    const bytes = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(
        bytes,
        length,
        bytes.length - length,
        length,
      );
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    const current = await file.stat();
    if (
      length !== info.size ||
      current.size !== info.size ||
      current.dev !== info.dev ||
      current.ino !== info.ino ||
      current.mode !== info.mode ||
      current.nlink !== info.nlink ||
      current.uid !== info.uid ||
      current.mtimeMs !== info.mtimeMs ||
      current.ctimeMs !== info.ctimeMs
    )
      throw new Error("Full verification report changed during read.");
    return bytes.subarray(0, length);
  } finally {
    await file.close();
  }
}
