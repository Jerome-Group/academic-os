import { opendir } from "node:fs/promises";
import { isMap, isSeq, parseDocument } from "yaml";
import { sha256 } from "../checksum.js";
import { resolveConfiguredAuditTarget } from "../cohort/index.js";
import {
  type AcademicConfig,
  loadLocalConfig,
  resolveStateRoot,
} from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import { validateResearchProjectDefinition } from "../conformance/validate-research-project-definition.js";
import {
  numberedRecordId,
  recordNumberKey,
} from "../contract/numbered-record.js";
import {
  resolveConfiguredResearchProjectRoots,
  resolveTarget,
} from "../mounted/index.js";
import { OperationalError } from "../operational-error.js";
import { isDoDate } from "../tasks/do-date.js";
import { FinishProblem } from "./finish-problem.js";
import { recordDirectory, recordText } from "./record-evidence.js";
import type { RecordCursor, StartupTarget, Target } from "./request.js";

const moduleAreas = [
  "10 Lectures",
  "20 Tutorials",
  "30 Revision",
  "40 Past Papers",
];
const researchAreas = ["10 Learning", "20 Exercises"];
const meetings = "20 Supervisor Meetings";

export async function resolveFinishTarget(
  configPath: string,
  target: StartupTarget,
) {
  const config = await loadLocalConfig(configPath);
  if (!("activeSemester" in config))
    throw new OperationalError(
      "invalid-config",
      "Finish requires the Academic OS cohort configuration.",
    );
  const stateRoot = await resolveStateRoot(config);
  const resolved = await resolveAcademicRoot(config, target);
  return { config, stateRoot, ...resolved };
}

async function resolveAcademicRoot(
  config: AcademicConfig,
  target: StartupTarget,
) {
  if ("module" in target) {
    const {
      moduleRoot: root,
      semester,
      module,
    } = await resolveTarget(
      resolveConfiguredAuditTarget(
        config,
        "semester" in target ? target.semester : undefined,
        target.module,
      ),
    );
    return {
      root,
      identity: { semester, module },
      active: config.semesters[semester]?.status === "active",
      writable: true,
      definitionPath: writtenControlPaths.definition,
      definitionMatches: (source: string) =>
        validateDefinition(source, module, semester).findings.every(
          ({ status }) => status === "pass",
        ),
    };
  }
  const { projectRoot: root, project } =
    await resolveConfiguredResearchProjectRoots(
      config,
      target.researchProject,
      { requireProject: true },
    );
  return {
    root,
    identity: { researchProject: project.key },
    active: project.status === "active",
    writable: project.status === "active",
    definitionPath: researchProjectControlPaths.definition,
    definitionMatches: (source: string) =>
      validateResearchProjectDefinition(source, project).every(
        ({ status }) => status === "pass",
      ),
  };
}

export type FinishTarget = Awaited<ReturnType<typeof resolveFinishTarget>>;

export async function definitionSha256(target: FinishTarget) {
  let source: string;
  try {
    source = await recordText(target.root, target.definitionPath);
  } catch {
    throw new FinishProblem(
      "pending",
      "definition-unavailable",
      "Make the configured Definition available in the mounted folder, then retry.",
    );
  }
  if (!target.definitionMatches(source))
    throw new FinishProblem(
      "conflict",
      "invalid-definition",
      "Reconcile the mounted Definition with the configured identity and current contract.",
    );
  return sha256(source);
}

export type PriorRecord = {
  path: string;
  sha256: string;
  date?: string;
  next?: string;
};

type DatedRecord = PriorRecord & { date: string };
type RecordClaim = DatedRecord & {
  digest: string;
  finalSpell?: { start: number; end: number };
  identity: string[];
  sessionId: string;
};
export type RecordClaims = Map<string, RecordClaim | undefined>;

function unavailable() {
  return new FinishProblem(
    "pending",
    "prior-record-unavailable",
    "Check the numbered records and their session dates in the selected academic folder.",
  );
}

function legacyRecord(path: string, body: string, area: string) {
  const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(
    body,
  );
  if (!frontmatter || /<!-- academic-finish:/u.test(body)) throw unavailable();
  const document = parseDocument(frontmatter[1] ?? "");
  if (document.errors.length > 0 || !isMap(document.contents))
    throw unavailable();
  const date = document.get("date");
  if (!isDoDate(date) || date < "0001-01-01") throw unavailable();
  const replacement = document.get("supersedes");
  const prior = isSeq(replacement)
    ? replacement.items.map((_, index) => document.getIn(["supersedes", index]))
    : replacement === undefined
      ? []
      : [replacement];
  if (
    !prior.every(
      (id) =>
        (typeof id === "string" || typeof id === "number") &&
        /^\d+$/u.test(String(id)),
    )
  )
    throw unavailable();
  const supersedes = prior.map((id) => recordNumberKey(String(id)));
  const target = document.get("target");
  const unit = document.get("unit");
  const identity = typeof target === "string" ? [target] : [];
  if (
    typeof unit === "string" &&
    (identity.length === 0 || area.endsWith("/10 Lectures"))
  )
    identity.push(unit);
  const sources = document.get("sources");
  if (isSeq(sources) && area.endsWith("/40 Past Papers")) {
    for (const [index] of sources.items.entries()) {
      const file = document.getIn(["sources", index, "file"]);
      if (typeof file === "string" && /_Questions\.pdf$/u.test(file))
        identity.push(file);
    }
  }
  const next = /^## Next[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*([^#\r\n][^\r\n]*)/imu
    .exec(body.slice(frontmatter[0].length))?.[1]
    ?.trim()
    .slice(0, 512);
  return {
    value: { path, sha256: sha256(body), date, ...(next && { next }) },
    supersedes,
    identity,
  };
}

export async function latestPriorRecord(
  root: string,
  target: Target,
  claims: RecordClaims,
  cursor?: RecordCursor,
  sessionId?: string,
): Promise<PriorRecord | undefined> {
  const foundClaims = new Set<string>();
  let latest: DatedRecord[] = [];
  const consider = (value: DatedRecord) => {
    const date = latest[0]?.date;
    if (date === undefined || value.date > date) latest = [value];
    else if (value.date === date) latest.push(value);
  };
  const requestedName =
    cursor && ("target" in cursor ? cursor.target : cursor.unit);
  const matches = (identity: readonly string[]) =>
    requestedName === undefined || identity.includes(requestedName);
  const selectedArea =
    cursor &&
    ("meeting" in cursor
      ? `${meetings}/${cursor.meeting}/${cursor.area}`
      : `70 Learning/${cursor.area}`);
  if (cursor && "researchProject" in target !== "meeting" in cursor)
    throw new FinishProblem(
      "conflict",
      "prior-record-scope",
      "Select a record area belonging to the requested academic target.",
    );
  const inScope = (claim: RecordClaim) =>
    (!selectedArea || claim.path.startsWith(`${selectedArea}/records/`)) &&
    (!cursor || !sessionId || sessionId === claim.sessionId) &&
    matches(claim.identity);

  const supersededPaths = new Set<string>();
  for await (const area of selectedArea
    ? [selectedArea]
    : recordAreas(root, target)) {
    const home = `${area}/records`;
    const paths = new Map<string, string>();
    const legacy = new Map<string, ReturnType<typeof legacyRecord>>();
    for await (const entry of (await optionalDirectory(root, home)) ?? []) {
      const prefix = numberedRecordId(entry.name);
      if (prefix === undefined) continue;
      const number = recordNumberKey(prefix);
      if (!entry.isFile() || paths.has(number)) throw unavailable();
      const path = `${home}/${entry.name}`;
      paths.set(number, path);
      if (claims.has(path)) foundClaims.add(path);
      else
        legacy.set(
          number,
          legacyRecord(path, await recordText(root, path), area),
        );
    }
    const belongsToSession = new Set<string>();
    for (const [number, { supersedes }] of [...legacy].sort(
      ([a], [b]) => a.length - b.length || a.localeCompare(b),
    )) {
      for (const before of supersedes) {
        const path = paths.get(before);
        if (BigInt(before) >= BigInt(number) || !path) throw unavailable();
        supersededPaths.add(path);
        const claim = claims.get(path);
        if (belongsToSession.has(before) || (claim && inScope(claim)))
          belongsToSession.add(number);
      }
    }
    for (const [number, { value, identity }] of legacy) {
      if (
        !supersededPaths.has(value.path) &&
        matches(identity) &&
        (!cursor || !sessionId || belongsToSession.has(number))
      )
        consider(value);
    }
  }
  for (const claim of claims.values()) {
    if (claim && inScope(claim) && !supersededPaths.has(claim.path))
      consider(claim);
  }
  if (latest.some(({ path }) => claims.has(path) && !foundClaims.has(path)))
    throw unavailable();
  let winner = latest[0];
  if (latest.length > 1) {
    const ranked = latest.map((record) => ({
      record,
      span: claims.get(record.path)?.finalSpell,
    }));
    const last = ranked.reduce((a, b) =>
      (a.span?.end ?? -Infinity) >= (b.span?.end ?? -Infinity) ? a : b,
    );
    const start = last.span?.start;
    if (
      start === undefined ||
      ranked.some(
        ({ span, record }) =>
          record !== last.record && (!span || span.end > start),
      )
    )
      throw new FinishProblem(
        "pending",
        "prior-record-ambiguous",
        "Check which numbered record continues this session. The latest records share a date without a verified order.",
      );
    winner = last.record;
  }
  if (!winner) return undefined;
  const claim = claims.get(winner.path);
  const body = await recordText(root, winner.path);
  if (
    sha256(body) !== winner.sha256 ||
    (claim && !body.endsWith(`<!-- academic-finish: ${claim.digest} -->\n`))
  )
    throw new FinishProblem(
      "conflict",
      "prior-record-drift",
      "Reread the numbered record and reconcile any saved Finish receipt before continuing.",
    );
  const { path, sha256: hash, date, next } = winner;
  return { path, sha256: hash, date, ...(next && { next }) };
}

async function optionalDirectory(root: string, relative: string) {
  try {
    return await opendir(await recordDirectory(root, relative));
  } catch (error) {
    if (
      error instanceof FinishProblem &&
      error.code === "record-directory-missing"
    )
      return undefined;
    throw error;
  }
}

async function* recordAreas(root: string, target: Target) {
  if ("module" in target) {
    for (const area of moduleAreas) yield `70 Learning/${area}`;
    return;
  }
  for await (const entry of (await optionalDirectory(root, meetings)) ?? []) {
    if (entry.isDirectory() && /^\d{4}-\d\d-\d\d \S/u.test(entry.name)) {
      for (const area of researchAreas)
        yield `${meetings}/${entry.name}/${area}`;
    }
  }
}
