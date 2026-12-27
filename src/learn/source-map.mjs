import { moduleControlPaths } from "../conformance/control-paths.js";
import { readSourceMap } from "../conformance/source-map.js";
import { selectSourceMapTarget } from "../conformance/source-map-target.js";
import { academicName, sittingYear } from "../contract/academic-name.js";
import {
  validateDefinition,
  validatePersonalDefinition,
} from "../conformance/validate-definition.js";
import { galleryWeekPaths } from "../contract/media-gallery.js";
import { sha256, TextDecoder, TextEncoder, withModule } from "./macos.mjs";
import { readPriorWork, tutorialFileKey } from "./prior-work.mjs";

function matchesStockControl(name, module, bytes, text) {
  const stock = ACADEMIC_OS_STOCK_LESSON_CONTROLS[name];
  if (!stock) return false;
  const { codeAt, hashes } = stock;
  if (codeAt === undefined) return hashes.includes(sha256(bytes));
  if (!text.startsWith(module, codeAt)) return false;
  const template = `${text.slice(0, codeAt)}MODULE_CODE${text.slice(codeAt + module.length)}`;
  const encoder = new TextEncoder();
  return (
    hashes.includes(sha256(encoder.encode(template))) &&
    encoder.encode(text).equals(bytes)
  );
}

function readLessonControls(read, decoder, module, fd, selected, map, fileKey) {
  const paths = {
    router: moduleControlPaths.agents,
    profile: moduleControlPaths.profile,
    procedure: moduleControlPaths.teachingProcedure,
    preferences: moduleControlPaths.teachingPreferences,
    localPreferences: "70 Learning/preferences.local.md",
  };
  const controls = Object.entries(paths).map(([name, path]) => {
    const bytes = read(path);
    if (bytes === undefined && name !== "localPreferences")
      throw new Error(`Missing lesson control: ${path}.`);
    return { name, path, bytes, text: bytes && decoder.decode(bytes) };
  });
  const lesson = {};
  for (const { name, path, bytes, text } of controls) {
    if (text === undefined) continue;
    lesson[name] = matchesStockControl(name, module, bytes, text)
      ? { path, stock: true }
      : name === "procedure"
        ? { path, ...directProcedure(text) }
        : { path, text };
  }
  if (selected && lesson.router.stock && lesson.procedure.stock) {
    const priorWork = readPriorWork(fd, selected, map, decoder, fileKey);
    if (priorWork) lesson.priorWork = priorWork;
  }
  for (const { path, bytes } of controls) {
    const after = read(path);
    if (bytes ? !after?.equals(bytes) : after !== undefined)
      throw new Error(`Lesson control changed during observation: ${path}.`);
  }
  return lesson;
}

function directProcedure(text) {
  const { length, sha256: expected } = ACADEMIC_OS_TEACHING_TAIL;
  const prefix = text.slice(0, -length);
  if (
    !prefix.includes("\n## Direct teaching\n") ||
    sha256(new TextEncoder().encode(text.slice(-length))) !== expected
  )
    return { scope: "full", text };
  return { scope: "direct", text: prefix };
}

function lessonSelection(selected, controls, fileKey) {
  if (
    selected?.selection.kind !== "tutorial" ||
    !controls?.router.stock ||
    !controls.procedure.stock ||
    !controls.preferences.stock ||
    controls.localPreferences
  )
    return selected;
  const name = selected.selection.name;
  const files = new Set(
    selected.units.flatMap(({ source }) =>
      source.tutorials.flatMap((block) =>
        typeof block !== "string" && block.block === name
          ? block.sources.map(({ file }) => fileKey(file))
          : [],
      ),
    ),
  );
  return {
    ...selected,
    units: selected.units.map((unit) => ({
      ...unit,
      source: {
        ...unit.source,
        tutorials: unit.source.tutorials.filter((block) =>
          typeof block === "string"
            ? files.has(fileKey(block))
            : block.block === name ||
              block.sources.some(({ file }) => files.has(fileKey(file))),
        ),
      },
    })),
  };
}

function readModuleSourceMap(root, personal, target, lesson) {
  const module = root.split("/").at(-1);
  return withModule(root, (read, _, fd) => {
    const definitionPath = moduleControlPaths.definition;
    const definitionBytes = personal ? read(definitionPath) : undefined;
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    const definition = personal
      ? validatePersonalDefinition(
          definitionBytes && decoder.decode(definitionBytes),
        )
      : undefined;
    const problem = definition?.findings.find(
      ({ status }) => status !== "pass",
    );
    if (problem) throw new Error(problem.evidence);

    const path = moduleControlPaths.sourceMap;
    const bytes = read(path);
    const source = bytes === undefined ? undefined : decoder.decode(bytes);
    const map = readSourceMap(source);
    if (map.kind !== "valid") throw new Error(map.finding.evidence);
    const selected =
      target === undefined ? undefined : selectSourceMapTarget(map, target);
    const fileKey =
      lesson && selected?.selection.kind === "tutorial"
        ? tutorialFileKey(fd)
        : undefined;
    const lessonControls = lesson
      ? readLessonControls(read, decoder, module, fd, selected, map, fileKey)
      : undefined;
    const after = read(path);
    if (after === undefined || !after.equals(bytes))
      throw new Error("Source Map changed during observation.");
    if (definitionBytes && !read(definitionPath)?.equals(definitionBytes))
      throw new Error("Module Definition changed during observation.");
    return {
      ...(definitionBytes && {
        definition: {
          path: definitionPath,
          sha256: sha256(definitionBytes),
          ...definition.definition,
        },
      }),
      schemaVersion: 1,
      outcome: "read",
      module,
      ...(lessonControls && { lesson: lessonControls }),
      sourceMap: {
        path,
        sha256: sha256(bytes),
        units: map.units,
        exerciseSets: map.exerciseSets,
        ...(!selected &&
          map.document.finals && { finals: map.document.finals }),
        ...lessonSelection(selected, lessonControls, fileKey),
      },
    };
  });
}

function readName([root, , label, issued, term]) {
  if (term !== undefined && !/^S[12]$/iu.test(term))
    throw new Error("Use S1 or S2.");
  const parts = root.split("/");
  const module = parts.at(-1);
  return withModule(root, (read) => {
    const path = moduleControlPaths.definition;
    const bytes = read(path);
    const source =
      bytes &&
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    const { definition, findings } = /^[A-Z]{2,4}\d{4}[A-Z]?$/u.test(module)
      ? validateDefinition(source, module, parts.at(-2))
      : validatePersonalDefinition(source);
    const problem = findings.find(({ status }) => status !== "pass");
    if (problem || !definition)
      throw new Error(problem?.evidence ?? "Missing Module identity.");
    if (!read(path)?.equals(bytes))
      throw new Error("Module Definition changed during observation.");
    const { code } = definition;
    const year = sittingYear(definition, issued, term && Number(term[1]));
    return { module: code, year, ...academicName(code, label, year) };
  });
}

export function run(args) {
  if (args[1] === "--name" && args.length >= 3 && args.length <= 5)
    return JSON.stringify(readName(args));
  if (
    args.length === 3 &&
    args[1] === "--week" &&
    /^(?:[1-9]|1[0-3])$/u.test(args[2])
  ) {
    const week = Number(args[2]);
    const folder = galleryWeekPaths[week - 1];
    const module = args[0].split("/").at(-1);
    return JSON.stringify(
      withModule(args[0], (_, list) => ({
        outcome: "read",
        module,
        week,
        folder,
        transcripts: list(folder)
          .filter(
            (name, _, names) =>
              !name.endsWith(".txt") ||
              !names.includes(`${name.slice(0, -4)}.md`),
          )
          .map((name) => {
            const parts =
              /^(\w+)-(\d{4}-\d{2}-\d{2})-([^/\r\n]+)\.(?:txt|md)$/u.exec(name);
            if (!parts || parts[1] !== module)
              throw new Error("Check the course and transcript name.");
            return {
              date: parts[2],
              purpose: parts[3],
              path: `${folder}/${name}`,
            };
          }),
      })),
    );
  }
  const personal = args.length === 2 && args[1] === "--personal";
  const lesson = args[1] === "--lesson";
  const target =
    args.length === 3 && (lesson || args[1] === "--target") && args[2].trim()
      ? args[2]
      : undefined;
  if (args.length !== 1 && !personal && target === undefined)
    throw new Error(ACADEMIC_OS_LEARN_USAGE);
  return JSON.stringify(readModuleSourceMap(args[0], personal, target, lesson));
}
