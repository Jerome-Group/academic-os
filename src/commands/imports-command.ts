import { loadLocalConfig } from "../config/index.js";
import { fileImports } from "../curation/file.js";
import { registerLectures } from "../curation/register-lectures.js";
import { observeImports } from "../imports/observe.js";
import { reason } from "../imports/targets.js";
import { OperationalError } from "../operational-error.js";
import { parseArgumentTokens } from "./argument-tokens.js";
import { type ImportsOperation, importsUsage } from "./usage.js";

export async function runImportsCommand(
  command: ImportsOperation,
  args: string[],
  json: boolean,
) {
  const usage = importsUsage(command);
  const { values, flags } = parseArgumentTokens({
    arguments: args,
    command,
    valueFlags:
      command === "file" ? ["--config", "--site", "--decisions"] : ["--config"],
    booleanFlags:
      command === "file" || command === "register"
        ? ["--json", "--preview"]
        : ["--json"],
    usage,
  });
  const path = values.get("--config");
  if (!path) throw new OperationalError("invalid-arguments", usage);
  const config = await loadLocalConfig(path);
  if (!("activeSemester" in config))
    throw new OperationalError(
      "invalid-config",
      "Imports require a cohort configuration.",
    );
  if (command === "register") {
    const result = await registerLectures(
      config,
      new Date(),
      flags.has("--preview"),
    );
    process.stdout.write(
      `${
        json
          ? JSON.stringify(result, null, 2)
          : [
              `${result.preview ? "Preview" : "Registration"} · ${result.registered} new · ${result.sources} ready · ${result.checks.length} checks`,
              ...result.gaps,
            ].join("\n")
      }\n`,
    );
    if (result.gaps.length) process.exitCode = 2;
    return;
  }
  if (command === "file") {
    const result = await fileImports(config, new Date(), {
      site: values.get("--site"),
      preview: flags.has("--preview"),
      decisions: values.get("--decisions"),
    }).catch((error) => {
      if (error instanceof OperationalError) throw error;
      throw new OperationalError(
        "invalid-target",
        `Curation could not finish. ${reason(error)}`,
      );
    });
    process.stdout.write(
      `${json ? JSON.stringify(result, null, 2) : filingSummary(result)}\n`,
    );
    if (result.gaps.length) process.exitCode = 2;
    return;
  }
  const { report } = await observeImports(config, new Date(), {
    preflight: command === "preflight",
  });
  const rows = [
    `NTULearn ${command} · ${report.outcome}`,
    ...report.sites.map((s) =>
      [
        s.target,
        s.destination,
        s.status,
        s.access,
        s.weekly && `weekly ${s.weekly.status}`,
      ]
        .filter(Boolean)
        .join(" · "),
    ),
  ];
  if (report.schedule && ["complete", "catch-up"].includes(report.schedule))
    rows.push(`Schedule · ${report.schedule}`);
  rows.push(...report.gaps);
  process.stdout.write(
    `${json ? JSON.stringify(report, null, 2) : rows.join("\n")}\n`,
  );
  process.exitCode =
    report.outcome === "unobserved"
      ? 2
      : report.outcome === "attention"
        ? 1
        : 0;
}

function filingSummary(result: Awaited<ReturnType<typeof fileImports>>) {
  const rows = [
    `${result.preview ? "Preview" : "Manual filing"} · ${result.modules.length} module sites · ${result.research.length} research sites`,
  ];
  for (const m of result.modules) {
    if (!m.changed && !m.resumed) continue;
    rows.push(
      [
        m.target,
        m.key,
        m.resumed ? "resumed" : "",
        m.changedMap
          ? result.preview
            ? "source links to update"
            : "source links updated"
          : "",
        `${m.recorded} decisions`,
      ]
        .filter(Boolean)
        .join(" · "),
    );
    if (m.overview?.changed) rows.push(`  ${m.overview.name}`);
    for (const path of m.placed) rows.push(`  ${path}`);
    for (const { from, to } of m.refiled)
      rows.push(`  Refiled ${from} → ${to}`);
    for (const n of m.notices)
      if (n.active) rows.push(`  ${n.summary} (${n.path})`);
    const archived = m.notices.filter((n) => !n.active).length;
    if (archived) rows.push(`  ${archived} archived notices retained`);
  }
  for (const { edition, status } of result.reviewed ?? [])
    rows.push(`Reviewed edition ${edition} · ${status}`);
  for (const r of result.research)
    rows.push(
      `${r.target} · ${r.verified} verified citations · ${r.pending.length} to check`,
    );
  for (const g of result.galleries)
    if (g.changed)
      rows.push(
        `${g.target} · ${g.changed} transcript changes in Media Gallery`,
      );
  if (
    !result.modules.some((m) => m.changed || m.resumed) &&
    !result.galleries.some((g) => g.changed)
  )
    rows.push(
      result.gaps.length
        ? "No completed filings to report."
        : "No new filings.",
    );
  if (result.gaps.length)
    rows.push(
      "Needs attention",
      ...result.gaps.map((g) => `  ${g}`),
      "Use --json for each site and recording.",
    );
  return rows.join("\n");
}
