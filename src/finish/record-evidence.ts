import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { join, posix } from "node:path";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { selectSourceMapTarget } from "../conformance/source-map-target.js";
import {
  finalAssessmentDirectory,
  finalPaperWorkFolders,
  readFinalPapers,
  selectFinalPaper,
} from "../learning-materials/final-papers.js";
import { ensureMaterialized } from "../mounted/ensure-materialized.js";
import { hashMaterializedSource } from "../mounted/hash-materialized-source.js";
import { resolveSafeFile } from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { directFilename } from "../native-rename.js";
import { FinishProblem } from "./finish-problem.js";
import type { FinishIntent, SessionRecord } from "./request.js";

const maximumControlBytes = 8 * 1024 * 1024;

function recordDirectoryRecovery(relative: string) {
  return `Leave the paths and nearby copies untouched. Have the Owner or authorized storage recovery verify the expected directory at ${relative} and restore it if displaced. Inspect again and resume any matching receipt.`;
}

export async function recordDirectory(root: string, relative: string) {
  let path = root;
  for (const component of relative.split("/")) {
    path = join(path, directFilename(component));
    const info = await optionalLstat(path);
    if (!info)
      throw new FinishProblem(
        "pending",
        "record-directory-missing",
        recordDirectoryRecovery(relative),
      );
    if (!info.isDirectory() || (await realpath(path)) !== path)
      throw new FinishProblem(
        "conflict",
        "unsafe-record-evidence",
        `Records require an ordinary directory. ${recordDirectoryRecovery(relative)}`,
      );
  }
  await ensureMaterialized(path, "entry");
  return path;
}

export async function recordText(root: string, relative: string) {
  const parts = relative.split("/").map(directFilename);
  const path = await resolveSafeFile(root, parts, "Finish record");
  await ensureMaterialized(path, "entry");
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const start = await file.stat({ bigint: true });
    if (!start.isFile() || start.size > maximumControlBytes)
      throw new Error(
        `Finish cannot read ordinary control bytes at ${relative}.`,
      );
    const bytes = await file.readFile();
    const end = await lstat(path, { bigint: true });
    if (
      !end.isFile() ||
      start.dev !== end.dev ||
      start.ino !== end.ino ||
      start.ctimeNs !== end.ctimeNs ||
      start.mtimeNs !== end.mtimeNs ||
      start.size !== end.size ||
      start.size !== BigInt(bytes.length) ||
      (await realpath(path)) !== path
    )
      throw new Error(`Finish control changed during readback at ${relative}.`);
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } finally {
    await file.close();
  }
}

export async function requireModuleRecordScope(
  root: string,
  intent: FinishIntent,
  record: SessionRecord,
  scope: Extract<SessionRecord["scope"], { units: string[] }>,
) {
  const map = readSourceMap(
    await recordText(root, writtenControlPaths.sourceMap),
  );
  if (map.kind !== "valid")
    throw new Error("Finish requires a valid Module Source Map.");
  let units = map.units.filter(
    ({ unit }) => scope.units.length === 0 || scope.units.includes(unit),
  );
  if (scope.units.length > 0 && units.length !== scope.units.length)
    throw new FinishProblem(
      "pending",
      "record-source-out-of-scope",
      "Finish record names a unit absent from the Module Source Map. Use the exact unit keys.",
    );

  const target = scope.target ?? intent.title.replace(/^review\s+/iu, "");
  const isTutorial = scope.area === "20 Tutorials";
  const selection =
    isTutorial && !scope.assignmentBrief
      ? selectSourceMapTarget(map, target)
      : undefined;
  const exerciseSet = selection?.exerciseSets[0];
  const tutorial =
    selection?.selection.kind === "tutorial" ? selection : undefined;
  const tutorialName = tutorial?.selection.name;
  const legacyUnits =
    isTutorial && !scope.assignmentBrief && !selection
      ? map.units.filter(({ source }) => source.tutorials.includes(target))
      : [];
  const legacyTutorial =
    legacyUnits.length > 0
      ? posix.basename(target, posix.extname(target))
      : undefined;
  if (exerciseSet && !sameUnits(scope.units, exerciseSet.units))
    throw new FinishProblem(
      "pending",
      "record-source-out-of-scope",
      "Finish record must name the exercise set’s exact Source Map units.",
    );
  if (tutorial || legacyTutorial) {
    const coveredUnits = tutorial?.units ?? legacyUnits;
    if (
      scope.units.length > 0 &&
      !sameUnits(
        scope.units,
        coveredUnits.map(({ unit }) => unit),
      )
    )
      throw new FinishProblem(
        "pending",
        "record-source-out-of-scope",
        "Finish record must name the tutorial’s exact Source Map units.",
      );
    units = coveredUnits;
  } else if (isTutorial && !exerciseSet && !scope.assignmentBrief) {
    throw new FinishProblem(
      "pending",
      "record-source-out-of-scope",
      "Select the exact Source Map tutorial block, exercise set, listed tutorial path, or issued assignment brief.",
    );
  }
  if (
    scope.assignmentBrief &&
    (!isTutorial ||
      !scope.target ||
      !scope.assignmentBrief.startsWith("30 Assessments/50 Assignments/") ||
      !record.sources.some(({ file }) => file === scope.assignmentBrief))
  ) {
    throw new FinishProblem(
      "pending",
      "record-source-out-of-scope",
      "Finish assignment requires an exact work folder and its issued brief. Cite the verified brief in the record sources.",
    );
  }
  const assignment = scope.assignmentBrief && scope.target;
  if (assignment) directFilename(assignment);

  const exactSources =
    exerciseSet?.sources ??
    (tutorial
      ? tutorial.units.flatMap(({ source }) =>
          source.tutorials.flatMap((entry) =>
            typeof entry === "object" && entry.block === tutorialName
              ? entry.sources
              : [],
          ),
        )
      : []);
  const sourcePaths = new Set(
    units.flatMap(({ source }) => [
      ...source.lectures,
      ...source.textbook,
      ...(source.supplementary_materials ?? []),
      ...(source.historical_reference ?? []),
      ...(exerciseSet || legacyTutorial
        ? []
        : [...(source.past_papers ?? []), ...(source.practice_tests ?? [])]),
      ...(isTutorial
        ? []
        : source.tutorials.flatMap((entry) =>
            typeof entry === "string"
              ? [entry]
              : entry.sources.map(({ file }) => file),
          )),
    ]),
  );
  if (exerciseSet) {
    for (const { sources } of map.exerciseSets)
      for (const { file } of sources) sourcePaths.delete(file);
    for (const { source } of map.units) {
      for (const entry of source.tutorials) {
        if (typeof entry === "string") sourcePaths.delete(entry);
        else for (const { file } of entry.sources) sourcePaths.delete(file);
      }
      for (const file of source.past_papers ?? []) sourcePaths.delete(file);
      for (const file of source.practice_tests ?? []) sourcePaths.delete(file);
    }
  }
  for (const { file } of exactSources) sourcePaths.add(file);
  if (legacyTutorial) sourcePaths.add(target);
  if (scope.assignmentBrief) sourcePaths.add(scope.assignmentBrief);

  const module = "module" in intent.target ? intent.target.module : undefined;
  const finals =
    scope.area === "40 Past Papers" &&
    module &&
    (await optionalLstat(join(root, finalAssessmentDirectory)))
      ? await readFinalPapers(root, module, map.document.finals ?? [])
      : [];
  const { issued, paper } = selectFinalPaper(
    finals,
    target,
    record.sources.map(({ file }) => file),
  );
  if (
    issued.length > 1 ||
    (issued.length > 0 && !paper) ||
    (scope.area === "40 Past Papers" && scope.target && !paper)
  )
    throw new Error(
      "Finish record requires one exact issued final matching the selected target.",
    );
  if (paper) {
    sourcePaths.add(paper.questions);
    if (paper.solutions) sourcePaths.add(paper.solutions);
    for (const other of finals) {
      if (other === paper) continue;
      sourcePaths.delete(other.questions);
      if (other.solutions) sourcePaths.delete(other.solutions);
    }
  }
  if (
    (intent.retirement || record.studyEvidence) &&
    (!paper ||
      !issued.includes(paper) ||
      (intent.retirement && scope.target !== paper.questions))
  )
    throw new Error(
      "Study disposition requires the exact cited issued questions file.",
    );
  if (intent.kind === "final-review") {
    if (!paper || !issued.includes(paper))
      throw new Error(
        "Finish Final Review requires the exact issued questions file.",
      );
    if (
      record.status === "complete" &&
      ["solutions", "concepts"].some(
        (role) =>
          !record.artifacts.some(
            (artifact) =>
              artifact.role === role && /\.pdf$/iu.test(artifact.path),
          ),
      )
    )
      throw new Error(
        "A complete Finish Final Review requires inspected Solutions and Concepts PDF and TeX pairs.",
      );
  }
  if (
    record.sources.some(
      ({ file, sourceId }) => sourceId !== undefined || !sourcePaths.has(file),
    )
  ) {
    throw new FinishProblem(
      "pending",
      "record-source-out-of-scope",
      "A source is outside the selected Module Source Map scope. Use only sources mapped to the selected target and units, with Module source IDs unset.",
    );
  }
  if (record.status === "complete" && scope.area === "10 Lectures") {
    const lectures = new Set(units.flatMap(({ source }) => source.lectures));
    if (!record.sources.some(({ file }) => lectures.has(file)))
      throw new Error(
        "A complete lecture record requires a mapped lecture source and locator.",
      );
  }
  const missingIssuedQuestions =
    record.status === "complete" &&
    Boolean(exerciseSet || tutorial || legacyTutorial) &&
    !record.sources.some(({ file }) =>
      legacyTutorial
        ? file === target && /_Questions$/iu.test(legacyTutorial)
        : exactSources.some(
            (source) =>
              source.file === file &&
              source.role.trim().toLowerCase() === "questions",
          ),
    );
  const paperFolders = paper && finalPaperWorkFolders(paper);
  const usedPaperFolders = new Set(
    record.artifacts.map(({ path }) => path.split("/")[2]),
  );
  if (paperFolders && usedPaperFolders.size > 1)
    throw new Error(
      "Finish artifacts must share the issued paper’s exact work home.",
    );
  const block = exerciseSet?.block ?? tutorialName ?? assignment;
  const folders = block
    ? [block]
    : legacyTutorial
      ? [legacyTutorial.replace(/_Questions$/iu, ""), legacyTutorial]
      : (paperFolders ??
        (scope.area === "10 Lectures" ? units.map(({ unit }) => unit) : []));
  return { folders, paper, finals, missingIssuedQuestions, exerciseSet };
}

function sameUnits(selected: readonly string[], expected: readonly string[]) {
  return (
    selected.length === expected.length &&
    expected.every((unit) => selected.includes(unit))
  );
}

export async function verifyRecordEvidence(
  root: string,
  area: string,
  artifactFolders: readonly string[],
  record: SessionRecord,
) {
  const artifactHomes =
    artifactFolders.length > 0
      ? artifactFolders.map((folder) => `${area}/${folder}/`)
      : [`${area}/`];
  for (const artifact of record.artifacts) {
    if (
      !artifactHomes.some((home) => artifact.path.startsWith(home)) ||
      artifact.path.startsWith(`${area}/records/`) ||
      artifact.path.split("/").some((component) => component.startsWith(".")) ||
      (artifact.role === "attempt" &&
        !/_Attempt(?:[ _-]\d{4}-\d{2}-\d{2})?$/iu.test(
          posix.basename(artifact.path, posix.extname(artifact.path)),
        ))
    ) {
      throw new Error(
        `Finish artifact is outside its selected work home or attempt naming: ${artifact.path}.`,
      );
    }
  }
  for (const [path, expected] of [
    ...record.sources.map(({ file, sha256 }) => [file, sha256] as const),
    ...record.artifacts.map(({ path, sha256 }) => [path, sha256] as const),
  ]) {
    path.split("/").forEach(directFilename);
    const current = await hashMaterializedSource(root, path);
    if (current.sha256 !== expected)
      throw new FinishProblem(
        "conflict",
        "record-evidence-changed",
        `Finish evidence changed at ${path}. Restore the intended bytes before resuming.`,
      );
  }
  for (const artifact of record.artifacts) {
    if (posix.extname(artifact.path).toLowerCase() !== ".pdf") continue;
    const path = await resolveSafeFile(
      root,
      artifact.path.split("/"),
      "Finish PDF",
    );
    const file = await open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const header = Buffer.alloc(5);
      if (
        !(await file.stat()).isFile() ||
        (await file.read(header, 0, header.length, 0)).bytesRead !==
          header.length ||
        header.toString("ascii") !== "%PDF-"
      )
        throw new Error(`Finish artifact has no PDF header: ${artifact.path}.`);
    } finally {
      await file.close();
    }
  }
}

export async function requireRecordAuthority(
  root: string,
  intent: FinishIntent,
) {
  const definition =
    "module" in intent.target
      ? writtenControlPaths.definition
      : researchProjectControlPaths.definition;
  const current = await hashMaterializedSource(root, definition);
  if (current.sha256 !== intent.definitionSha256)
    throw new Error(
      "Finish authority changed. Inspect the current Definition before retrying.",
    );
}
