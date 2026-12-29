import {
  locatedRecord,
  readRecordRenames,
  requireRenameSources,
  type RecordRenames,
} from "../learning-materials/record-renames.js";
import { opendir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { sha256 } from "../checksum.js";
import { isRecord } from "../conformance/value-shape.js";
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
  parseFinalQuestionsPath,
  parseFinalStudyRequest,
} from "../contract/final-paper-identity.js";
import {
  bindRecordQuestions,
  groupNumberedRecords,
  type NumberedRecord,
  numberedRecordId,
  type PaperBinding,
  type RecordIdentity,
  recordIdentity,
  recordNumberKey,
  replacementNumbers,
  resolveRecordReplacement,
} from "../contract/numbered-record.js";
import {
  finalAssessmentDirectory,
  matchFinalPapers,
  readFinalPapers,
  selectFinalPaper,
} from "../learning-materials/final-papers.js";
import {
  resolveConfiguredResearchProjectRoots,
  resolveTarget,
} from "../mounted/index.js";
import { optionalLstat } from "../mounted/seed-file.js";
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
  fileMoves?: { from: string; to: string }[];
};

type DatedRecord = PriorRecord & {
  date: string;
  historicalAppend?: boolean;
  mode?: string | undefined;
  script?: string | undefined;
  administrative?: boolean;
  taskId?: string | undefined;
  listId?: string | undefined;
};
type RecordClaim = DatedRecord & {
  predecessor?: { path: string; sha256: string };
  digest: string;
  priorRecordSha256?: string;
  measured?: { firstStart: number; finalSpell: { start: number; end: number } };
  identity: RecordIdentity;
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

type IndexedRecord = NumberedRecord & {
  claim?: RecordClaim | undefined;
  legacy?: DatedRecord;
  supersedes: string[];
};

function legacyRecord(
  path: string,
  body: string,
  area: string,
  papers?: readonly PaperBinding[],
  renames?: RecordRenames,
) {
  const header = locatedRecord(path, body, renames);
  const fileMoves = renames?.records.get(basename(path))?.moves;
  if (!header || /<!-- academic-finish:/u.test(body)) throw unavailable();
  const { fields, content } = header;
  const date = fields.date;
  if (!isDoDate(date) || date < "0001-01-01") throw unavailable();
  const supersedes = replacementNumbers(fields.supersedes);
  if (!supersedes) throw unavailable();
  const next = /^## Next[ \t]*\r?\n(?:[ \t]*\r?\n)*[ \t]*([^#\r\n][^\r\n]*)/imu
    .exec(content)?.[1]
    ?.trim()
    .slice(0, 512);
  const append = fields.historical_append;
  const hash = (value: unknown) =>
    typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
  const historicalAppend =
    isRecord(append) &&
    append.schema === 1 &&
    hash(append.key) &&
    hash(append.evidence_sha256) &&
    !supersedes.length;
  const scripts = Array.isArray(fields.sources)
    ? fields.sources.flatMap((source) =>
        isRecord(source) &&
        typeof source.file === "string" &&
        source.file.endsWith("_Attempt.pdf")
          ? [source.file]
          : [],
      )
    : [];
  const sha = sha256(body);
  return {
    sha256: sha,
    legacy: {
      path,
      sha256: sha,
      date,
      ...(next && { next }),
      ...(fileMoves && { fileMoves }),
      historicalAppend,
      listId:
        typeof fields.task_list_id === "string"
          ? fields.task_list_id
          : undefined,
      mode: typeof fields.mode === "string" ? fields.mode : undefined,
      taskId: typeof fields.task_id === "string" ? fields.task_id : undefined,
      script: scripts.length
        ? JSON.stringify([...new Set(scripts)].sort())
        : undefined,
      administrative:
        fields.task_disposition === "administrative-retirement" &&
        fields.study_evidence === "unknown" &&
        fields.status === "parked",
    },
    supersedes,
    identity: recordIdentity(fields, area.endsWith("/40 Past Papers"), papers),
  };
}

async function linkedStudyRecord(
  root: string,
  latest: DatedRecord[],
  claims: RecordClaims,
) {
  const byDigest = new Map<string, RecordClaim>();
  const cited = new Set<string>();
  const first = latest[0] && claims.get(latest[0].path);
  if (!first) return undefined;
  for (const record of latest) {
    const claim = claims.get(record.path);
    if (
      !claim ||
      dirname(claim.path) !== dirname(first.path) ||
      !isDeepStrictEqual(claim.identity, first.identity)
    )
      return undefined;
    byDigest.set(claim.sha256, claim);
    if (claim.priorRecordSha256) cited.add(claim.priorRecordSha256);
  }
  const tips = latest.filter(({ sha256 }) => !cited.has(sha256));
  const tip = tips[0];
  if (!tip || tips.length !== 1) return undefined;
  let current = byDigest.get(tip.sha256);
  let start = Infinity;
  while (current) {
    if (current.measured) {
      if (current.measured.finalSpell.end > start) return undefined;
      start = current.measured.firstStart;
    }
    if (current.path !== tip.path)
      await requirePriorBytes(root, current, current);
    byDigest.delete(current.sha256);
    current = current.priorRecordSha256
      ? byDigest.get(current.priorRecordSha256)
      : undefined;
  }
  return byDigest.size === 0 ? tip : undefined;
}

export async function latestPriorRecord(
  root: string,
  target: Target,
  claims: RecordClaims,
  cursor?: RecordCursor,
  sessionId?: string,
  papers?: Awaited<ReturnType<typeof readFinalPapers>>,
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
  let selectedQuestions =
    cursor?.area === "40 Past Papers" &&
    requestedName &&
    parseFinalQuestionsPath(requestedName)
      ? requestedName
      : undefined;
  const matches = ({ target, unit, questions }: RecordIdentity) =>
    requestedName === undefined ||
    (selectedQuestions !== undefined
      ? questions === selectedQuestions
      : target === requestedName ||
        (unit === requestedName &&
          (!target || cursor?.area === "10 Lectures")) ||
        questions === requestedName);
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
  let catalog = papers;
  function publishedIdentity(identity: RecordIdentity) {
    if (!catalog || !identity.citations?.length) return identity;
    const { issued, paper } = selectFinalPaper(
      catalog,
      identity.target ?? "",
      identity.citations,
    );
    if (!issued.length) return bindRecordQuestions(identity, catalog);
    return {
      ...identity,
      questions: issued.length === 1 ? paper?.questions : undefined,
    };
  }
  const inScope = (claim: RecordClaim) =>
    (!selectedArea || claim.path.startsWith(`${selectedArea}/records/`)) &&
    (!cursor || !sessionId || sessionId === claim.sessionId) &&
    matches(publishedIdentity(claim.identity));

  const supersededPaths = new Set<string>();
  for await (const area of selectedArea
    ? [selectedArea]
    : recordAreas(root, target)) {
    const home = `${area}/records`;
    const directory = await optionalDirectory(root, home);
    if (!directory) continue;
    if (
      !catalog &&
      area === "70 Learning/40 Past Papers" &&
      "module" in target &&
      (await optionalLstat(join(root, finalAssessmentDirectory)))
    )
      catalog = await readFinalPapers(root, target.module);
    if (catalog && requestedName && cursor?.area === "40 Past Papers") {
      const named = matchFinalPapers(
        catalog,
        parseFinalStudyRequest(requestedName).name,
      );
      if (named.length > 1)
        throw new FinishProblem(
          "pending",
          "prior-record-ambiguous",
          "Select the exact questions file for this final edition.",
        );
      selectedQuestions ??= named[0]?.questions;
    }
    const renames =
      area === "70 Learning/40 Past Papers" && "module" in target
        ? await readRecordRenames(root, catalog)
        : undefined;
    const entries: IndexedRecord[] = [];
    for await (const entry of await opendir(directory)) {
      const prefix = numberedRecordId(entry.name);
      if (prefix === undefined) continue;
      const number = recordNumberKey(prefix);
      if (!entry.isFile()) throw unavailable();
      const path = `${home}/${entry.name}`;
      if (claims.has(path)) {
        foundClaims.add(path);
        const claim = claims.get(path);
        const prior = claim?.predecessor;
        const id = prior && numberedRecordId(basename(prior.path));
        if (prior && !id) throw unavailable();
        entries.push({
          path,
          number,
          claim,
          identity: publishedIdentity(claim?.identity ?? {}),
          supersedes: id ? [recordNumberKey(id)] : [],
        });
      } else {
        entries.push({
          path,
          number,
          ...legacyRecord(
            path,
            await recordText(root, path),
            area,
            catalog,
            renames,
          ),
        });
      }
    }
    requireRenameSources(
      renames,
      entries.filter((entry) => entry.legacy),
    );
    const groups = groupNumberedRecords(entries);
    const belongsToSession = new Set<string>();
    const ordered = [...groups.entries()]
      .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0))
      .flatMap(([, group]) => group);
    for (const entry of ordered) {
      for (const before of entry.supersedes) {
        const candidates = groups.get(before) ?? [];
        const resolution = resolveRecordReplacement(entry.identity, candidates);
        const expected =
          entry.claim && inScope(entry.claim)
            ? entry.claim.predecessor
            : undefined;
        if (
          expected &&
          (!("predecessor" in resolution) ||
            resolution.predecessor.path !== expected.path ||
            (resolution.predecessor.legacy ?? resolution.predecessor.claim)
              ?.sha256 !== expected.sha256)
        )
          throw new FinishProblem(
            "conflict",
            "prior-record-drift",
            "Reconcile the exact earlier record before using this administrative correction.",
          );
        if ("unrelated" in resolution) continue;
        if (
          "unresolved" in resolution ||
          BigInt(before) >= BigInt(entry.number)
        ) {
          const possible =
            "unresolved" in resolution ? resolution.unresolved : candidates;
          if (
            !matches(entry.identity) &&
            !possible.some(({ identity }) => matches(identity))
          )
            continue;
          if (!groups.has(before) || BigInt(before) >= BigInt(entry.number))
            throw unavailable();
          throw new FinishProblem(
            "pending",
            "prior-record-ambiguous",
            "Check which record the numeric replacement refers to within the selected work.",
          );
        }
        const { predecessor } = resolution;
        supersededPaths.add(predecessor.path);
        if (predecessor.claim && (expected || inScope(predecessor.claim)))
          await requirePriorBytes(root, predecessor.claim, predecessor.claim);
        if (
          belongsToSession.has(predecessor.path) ||
          (predecessor.claim && inScope(predecessor.claim))
        )
          belongsToSession.add(entry.path);
      }
    }
    for (const { path, legacy, identity } of ordered) {
      if (
        legacy &&
        !supersededPaths.has(path) &&
        matches(identity) &&
        (!cursor || !sessionId || belongsToSession.has(path))
      )
        consider(legacy);
    }
  }
  for (const claim of claims.values()) {
    if (claim && inScope(claim) && !supersededPaths.has(claim.path))
      consider(claim);
  }
  if (latest.some(({ path }) => claims.has(path) && !foundClaims.has(path)))
    throw unavailable();
  if (
    selectedQuestions &&
    latest.length > 1 &&
    latest.every(({ path }) => !claims.has(path))
  ) {
    const work = latest.filter(({ historicalAppend }) => !historicalAppend);
    const [original] = work;
    if (
      original &&
      work.length === 1 &&
      latest.every((item) => {
        if (item === original) return true;
        if (item.administrative && !item.script) return true;
        for (const field of ["mode", "taskId", "listId", "script"] as const) {
          if (item[field] && original[field] && item[field] !== original[field])
            return false;
        }
        return (
          (item.script && item.script === original.script) ||
          (item.taskId && item.taskId === original.taskId)
        );
      })
    )
      latest = work;
  }
  let winner = latest[0];
  if (latest.length > 1) {
    const ranked = latest.map((record) => ({
      record,
      span: claims.get(record.path)?.measured?.finalSpell,
    }));
    const last = ranked.reduce((a, b) =>
      (a.span?.end ?? -Infinity) >= (b.span?.end ?? -Infinity) ? a : b,
    );
    const start = last.span?.start;
    winner =
      start !== undefined &&
      ranked.every(
        ({ span, record }) =>
          record === last.record || (span && span.end <= start),
      )
        ? last.record
        : await linkedStudyRecord(root, latest, claims);
    if (!winner)
      throw new FinishProblem(
        "pending",
        "prior-record-ambiguous",
        "Check which numbered record continues this session. The latest records share a date without a verified order.",
      );
  }
  if (!winner) return undefined;
  await requirePriorBytes(root, winner, claims.get(winner.path));
  const { path, sha256: hash, date, next, fileMoves } = winner;
  return {
    path,
    sha256: hash,
    date,
    ...(next && { next }),
    ...(fileMoves && { fileMoves }),
  };
}

async function requirePriorBytes(
  root: string,
  record: DatedRecord,
  claim?: RecordClaim,
) {
  const body = await recordText(root, record.path);
  if (
    sha256(body) !== record.sha256 ||
    (claim && !body.endsWith(`<!-- academic-finish: ${claim.digest} -->\n`))
  )
    throw new FinishProblem(
      "conflict",
      "prior-record-drift",
      "Reread the numbered record and reconcile any saved Finish receipt before continuing.",
    );
}

async function optionalDirectory(root: string, relative: string) {
  try {
    return await recordDirectory(root, relative);
  } catch (error) {
    if (!(error instanceof FinishProblem)) throw error;
    if (error.code === "record-directory-missing") return undefined;
    throw new FinishProblem(
      error.outcome,
      "prior-record-unavailable",
      error.next,
    );
  }
}

async function* recordAreas(root: string, target: Target) {
  if ("module" in target) {
    for (const area of moduleAreas) yield `70 Learning/${area}`;
    return;
  }
  const directory = await optionalDirectory(root, meetings);
  if (!directory) return;
  for await (const entry of await opendir(directory)) {
    if (entry.isDirectory() && /^\d{4}-\d\d-\d\d \S/u.test(entry.name)) {
      for (const area of researchAreas)
        yield `${meetings}/${entry.name}/${area}`;
    }
  }
}
