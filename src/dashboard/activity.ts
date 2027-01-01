import { basename, join } from "node:path";
import { z } from "zod";
import { sha256 } from "../checksum.js";
import { planCohortAudit } from "../cohort/plan-cohort-audit.js";
import { type AcademicConfig, resolveStateRoot } from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { readGalleryState } from "../curation/gallery.js";
import { ledger } from "../curation/reader.js";
import { curationEvent } from "../curation/records.js";
import { digest } from "../imports/records.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { optional, readLocal, receipt } from "./observation.js";

export type ActivityRow = {
  at: string;
  module: string;
  title: string;
  decision: "curated" | "source-only" | "notice";
  reason?: string;
  status: "Filed" | "Renamed" | "Refiled" | "Recorded";
  model?: string;
};

const limit = 4 * 1024 * 1024;
const releaseCount = 12;
const decisionCount = 200;
const byTime = (a: ActivityRow, b: ActivityRow) =>
  b.at.localeCompare(a.at) ||
  a.module.localeCompare(b.module) ||
  a.title.localeCompare(b.title);

export function displayText(value: string, max: number) {
  if (
    /[\\/@<>\p{C}]|\b(?:https?|file):|\b(?:api[ _-]?key|token|secret|password|authorization)\s*[:=]|\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]+|\b[a-f\d]{32,}\b/iu.test(
      value,
    )
  )
    return undefined;
  return value.trim().slice(0, max) || undefined;
}

export async function modelEvidence(config: AcademicConfig, before: string) {
  const root = await resolveStateRoot(config);
  const { data, digest: hash } = await receipt(
    join(root, "filing", "filing-reader.json"),
    z.strictObject({ data: ledger, digest }),
    limit,
  );
  if (sha256(JSON.stringify(data)) !== hash) return undefined;
  const attempts = new Map<string, Set<string>>();
  const choices = new Map<string, Set<string>>();
  for (const { choice } of data.saved) {
    const evidence = choices.get(choice.id) ?? new Set();
    evidence.add(choice.evidence.trim());
    choices.set(choice.id, evidence);
  }
  for (const attempt of data.attempts) {
    if (
      attempt.status !== "complete" ||
      Date.parse(attempt.startedAt) > Date.parse(before)
    )
      continue;
    for (const edition of attempt.editions) {
      const models = attempts.get(edition) ?? new Set();
      models.add(attempt.model);
      attempts.set(edition, models);
    }
  }
  return (edition: string, evidence: string) => {
    if (!choices.get(edition)?.has(evidence)) return undefined;
    const models = attempts.get(edition);
    const model = models?.size === 1 ? models.values().next().value : undefined;
    return model && /^gpt-[\w.-]{1,48}$/u.test(model) ? model : undefined;
  };
}

async function moduleActivity(
  target: ReturnType<typeof planCohortAudit>["targets"][number],
  before: string,
  modelFor: Awaited<ReturnType<typeof modelEvidence>> | null,
) {
  const { module, moduleRoot } = await resolveTarget(target);
  const text = await readLocal(
    join(moduleRoot, writtenControlPaths.curationRegister),
    limit,
  );
  const decisions = moduleDecisions(text);
  const changes = new Map<
    string,
    { at: string; status: "Renamed" | "Refiled" }
  >();
  for (const line of text.trimEnd().split(/\r?\n/u)) {
    if (!line) continue;
    const value = JSON.parse(line);
    if (value.rename || value.refile) {
      const event = curationEvent.parse(value);
      changes.set(event.edition, {
        at: event.timestamp,
        status: "rename" in event ? "Renamed" : "Refiled",
      });
    }
  }

  const latest = new Map<string, ActivityRow>();
  const history: ActivityRow[] = [];
  for (const [edition, row] of decisions) {
    const change = changes.get(edition);
    const at = new Date(change?.at ?? row.timestamp).toISOString();
    const title = displayText(
      basename(row.placement?.destination ?? row.relativePath),
      255,
    );
    if (!title || at > before) continue;
    const reason = displayText(row.evidence, 240);
    const model = modelFor?.(edition, row.evidence);
    const item: ActivityRow = {
      at,
      module,
      title,
      decision: row.decision,
      status: change?.status ?? (row.placement ? "Filed" : "Recorded"),
      ...(reason ? { reason } : {}),
      ...(model ? { model } : {}),
    };
    history.push(item);
    const key = row.siteId + row.sourceIdentity;
    if (row.placement && at >= (latest.get(key)?.at ?? ""))
      latest.set(key, item);
  }
  return { history, latest: [...latest.values()] };
}

export async function activity(config: AcademicConfig, now = new Date()) {
  const recentReleases: ActivityRow[] = [];
  const filingDecisions: ActivityRow[] = [];
  const before = now.toISOString();
  const modelFor = await optional(() => modelEvidence(config, before));
  for (const target of collection(config).slice(0, 64)) {
    const rows = await optional(() => moduleActivity(target, before, modelFor));
    if (!rows) continue;
    recentReleases.push(...rows.latest);
    recentReleases.sort(byTime).splice(releaseCount);
    filingDecisions.push(...rows.history);
    filingDecisions.sort(byTime).splice(decisionCount);
  }
  return { recentReleases, filingDecisions };
}

function collection(config: AcademicConfig) {
  const semesters = [
    config.activeSemester,
    ...Object.keys(config.semesters)
      .filter((semester) => config.semesters[semester]?.status === "past")
      .sort()
      .reverse(),
  ];
  return semesters.flatMap(
    (semester) => planCohortAudit(config, semester).targets,
  );
}
export async function recordings(config: AcademicConfig) {
  const root = await resolveStateRoot(config);
  const targets = collection(config);
  const latest: {
    module: string;
    title: string;
    date: string;
    week: number;
    part: number;
    purpose: string;
    filed: boolean;
  }[] = [];
  const modules: { module: string; total: number; filed: number }[] = [];
  let partial = targets.length > 64;
  for (const target of targets.slice(0, 64)) {
    const result = await optional(async () => {
      const { module, moduleRoot } = await resolveTarget(target);
      const rows = await readGalleryState(
        join(root, "filing", sha256(moduleRoot), "recordings.json"),
        module,
      );
      let filed = 0;
      for (const row of rows.values()) {
        const ready = !!row.digest && !row.pending;
        if (ready) filed++;
        latest.push({
          module,
          title: displayText(row.title, 160) ?? "Private recording",
          purpose: displayText(row.purpose, 100) ?? "Lesson",
          date: row.date,
          week: row.week,
          part: row.part,
          filed: ready,
        });
      }
      return { module, total: rows.size, filed };
    });
    if (!result) {
      partial = true;
      continue;
    }
    if (result.total) modules.push(result);
    latest
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          a.module.localeCompare(b.module) ||
          a.purpose.localeCompare(b.purpose) ||
          a.part - b.part ||
          a.title.localeCompare(b.title),
      )
      .splice(6);
  }
  return {
    latest,
    modules: modules.sort(
      (a, b) => b.total - a.total || a.module.localeCompare(b.module),
    ),
    partial,
  };
}
