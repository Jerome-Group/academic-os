import type { ResearchProjectProfile } from "../conformance/research-types.js";
import { lstat, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { sha256 } from "../checksum.js";
import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import {
  resolveConfiguredResearchProjects,
  type AcademicConfig,
} from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { researchProjectPaths } from "../conformance/research-project-control-paths.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import {
  readResearchProjectNtulearnCourseId,
  validateResearchProjectDefinition,
} from "../conformance/validate-research-project-definition.js";
import { readNoFollow, readSafeFile } from "../mounted/read-safe-file.js";
import {
  readResearchProjectAuthority,
  researchProjectFormat,
} from "../mounted/research-project-authority.js";
import { resolveConfiguredResearchProjectRoots } from "../mounted/resolve-configured-research-project-roots.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";
import { type Course, decode, pathKey, settings } from "./records.js";

export type Owner = {
  target: string;
  root: string;
  active: boolean;
} & (
  | { kind: "module" }
  | { kind: "research-project"; profile: ResearchProjectProfile }
);
export type Route = Declaration & { course: Course };
export type SiteReport = {
  target: string;
  destination: string;
  status: string;
  key?: string;
  siteId?: string;
  error?: string;
  finishedAt?: string | null;
  lastSuccessfulAt?: string | null;
  unread?: string[];
  entries?: number;
  changed?: number;
};
type Declaration = Owner & {
  destination: string;
  courseId?: string;
  singleSite: boolean;
};
export function reason(error: unknown) {
  return error instanceof Error && !("errno" in error)
    ? error.message
    : "Local evidence unavailable.";
}

async function physical(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== "ENOENT" ||
      dirname(path) === path
    )
      throw error;
    return join(await physical(dirname(path)), basename(path));
  }
}

export async function configuredCourses(text: string) {
  const courses: Course[] = [];
  for (const entry of decode(
    text,
    settings,
    "NTULearn courses (use absolute destinations)",
  ).courses) {
    const destination = await physical(resolve(entry.destination));
    const key = pathKey(destination);
    if (
      courses.some(
        (s) =>
          s.key.toLowerCase() === entry.key.toLowerCase() ||
          s.courseId === entry.courseId,
      )
    )
      throw new Error("Duplicate NTULearn course ID or key.");
    if (
      courses.some(
        ({ destination: path }) =>
          pathKey(path) === key ||
          key.startsWith(pathKey(path) + sep) ||
          pathKey(path).startsWith(key + sep),
      )
    )
      throw new Error("NTULearn destinations overlap.");
    courses.push({
      ...entry,
      destination,
      siteId: sha256(entry.courseId),
      destinationSha256: sha256(destination),
    });
  }
  return courses;
}

export async function importPlan(config: AcademicConfig, index?: MorningIndex) {
  const options = config.ntulearn;
  if (!options)
    throw new Error(
      "NTULearn configuration unavailable. Set coursesPath and schedulePath.",
    );
  const read = () => readNoFollow(options.coursesPath, 1024 * 1024);
  const before = await read();
  const courses = await configuredCourses(before);
  const sites: SiteReport[] = [];
  const routes: Route[] = [];
  const declarations = new Map<string, Declaration>();
  const ambiguous = new Set<string>();
  const checks: Array<() => Promise<void>> = [];
  async function definitions(
    owner: Owner,
    path: string,
    load: () => Promise<{
      digest: string;
      value: { roots: string[]; courseId?: string };
    }>,
    identity?: unknown,
  ) {
    const stamp = () => fileStamp(owner.root, path);
    const original = await stamp();
    const { value } = index
      ? await index.observe(
          `bindings/1/${JSON.stringify([owner, identity])}/${path}`,
          stamp,
          load,
        )
      : await load();
    checks.push(async () => {
      if (original !== (await stamp()))
        throw new Error(
          `${owner.target} Definition changed during inspection.`,
        );
    });
    for (const destination of value.roots) {
      const key = pathKey(join(owner.root, destination));
      if (declarations.has(key) || ambiguous.has(key)) {
        ambiguous.add(key);
        declarations.delete(key);
        throw new Error("Multiple declarations for one importer destination.");
      }
      declarations.set(key, {
        ...owner,
        singleSite: value.roots.length === 1,
        destination,
        ...(value.courseId ? { courseId: value.courseId } : {}),
      });
    }
  }
  const expectedOwner = (name: string) =>
    courses.some(
      (s) => pathKey(basename(dirname(s.destination))) === pathKey(name),
    );
  for (const [semester, entry] of Object.entries(config.semesters)) {
    const active = semester === config.activeSemester;
    for (const module of entry.modules) {
      if (!active && !expectedOwner(module)) continue;
      const target = `${semester}/${module}`;
      try {
        const { moduleRoot: root } = await resolveTarget(
          resolveConfiguredAuditTarget(config, semester, module),
        );
        const path = writtenControlPaths.definition;
        await definitions(
          { target, active, root, kind: "module" },
          path,
          async () => {
            const source = await readSafeFile(
              root,
              path.split("/"),
              "Module Definition",
            );
            const { findings, importerRoots } = validateDefinition(
              source,
              module,
              semester,
            );
            const errors = findings.filter((f) => f.status !== "pass");
            if (errors.length)
              throw new Error(errors.map((f) => f.evidence).join(" "));
            return { digest: sha256(source), value: { roots: importerRoots } };
          },
        );
      } catch (error) {
        sites.push({
          target,
          destination: "",
          status: "invalid",
          error: reason(error),
        });
      }
    }
  }
  for (const project of resolveConfiguredResearchProjects(config)) {
    const active = project.status === "active";
    if (!active && !expectedOwner(project.folder)) continue;
    const target = `Research/${project.key}`;
    try {
      const { projectRoot: root } = await resolveConfiguredResearchProjectRoots(
        config,
        project.key,
      );
      const kind = await researchProjectFormat(root);
      const path = researchProjectPaths(kind).definition;
      await definitions(
        {
          target,
          active,
          root,
          kind: "research-project",
          profile: project.profile ?? "generic",
        },
        path,
        async () => {
          const authority = await readResearchProjectAuthority(root);
          const source = authority.definitionSource;
          if (
            !source ||
            kind !== authority.kind ||
            validateResearchProjectDefinition(source, project, kind).some(
              (f) => f.status !== "pass",
            )
          )
            throw new Error(
              "Research Definition does not match the configured project.",
            );
          const courseId = readResearchProjectNtulearnCourseId(source);
          return {
            digest: sha256(source),
            value: courseId ? { roots: ["NTULearn"], courseId } : { roots: [] },
          };
        },
        project,
      );
      checks.push(async () => {
        if ((await researchProjectFormat(root)) !== kind)
          throw new Error("Research Definition changed during inspection.");
      });
    } catch (error) {
      sites.push({
        target,
        destination: "",
        status: "invalid",
        error: reason(error),
      });
    }
  }
  for (const course of courses) {
    const key = pathKey(course.destination);
    const binding = declarations.get(key);
    declarations.delete(key);
    const site = {
      target: binding?.target ?? course.key,
      destination: binding?.destination ?? basename(course.destination),
      key: course.key,
      siteId: course.siteId,
    };
    if (binding?.courseId && binding.courseId !== course.courseId) {
      sites.push({
        ...site,
        status: "invalid",
        error: "Research course ID differs from the NTULearn route.",
      });
      continue;
    }
    if (!course.enabled) {
      sites.push({ ...site, status: "excluded" });
      continue;
    }
    if (!binding) {
      sites.push({
        ...site,
        status: "undeclared",
        error: "Enabled destination has no academic declaration.",
      });
      continue;
    }
    try {
      const path = join(binding.root, binding.destination);
      const verify = async () => {
        const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
          return undefined;
        });
        // A declared mirror may be created by the first sync. Project only
        // the last component, under an existing physical academic root.
        const actual = info
          ? await realpath(path)
          : join(await realpath(binding.root), binding.destination);
        if ((info && !info.isDirectory()) || actual !== course.destination)
          throw new Error(
            "Mirror must be an ordinary directory at the declared destination.",
          );
      };
      await verify();
      checks.push(verify);
      routes.push({ ...binding, course });
    } catch (error) {
      sites.push({ ...site, status: "invalid", error: reason(error) });
    }
  }
  for (const { active, target, destination } of declarations.values()) {
    if (active)
      sites.push({
        target,
        destination,
        status: "unconfigured",
        error: "Expected coverage unknown. No NTULearn course mapping.",
      });
  }
  async function confirm() {
    for (const check of checks) await check();
    if (
      (await read()) !== before ||
      JSON.stringify(await configuredCourses(before)) !==
        JSON.stringify(courses)
    )
      throw new Error("NTULearn configuration changed during inspection.");
  }
  return {
    sites,
    routes,
    courses,
    confirm,
    schedulePath: options.schedulePath,
  };
}
