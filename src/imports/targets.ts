import { lstat, realpath } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { sha256 } from "../checksum.js";
import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import {
  type AcademicConfig,
  resolveConfiguredResearchProjects,
} from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import type { ResearchProjectProfile } from "../conformance/research-types.js";
import { validateDefinition } from "../conformance/validate-definition.js";
import {
  readResearchProjectNtulearnCourseId,
  validateResearchProjectDefinition,
} from "../conformance/validate-research-project-definition.js";
import { isContainedBy } from "../mounted/is-contained-by.js";
import { readNoFollow, readSafeFile } from "../mounted/read-safe-file.js";
import { readResearchProjectAuthority } from "../mounted/research-project-authority.js";
import { resolveConfiguredResearchProjectRoots } from "../mounted/resolve-configured-research-project-roots.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import type { Access, WeeklyEvidence } from "./attempts.js";
import { type Course, decode, pathKey, settings } from "./records.js";

export type Owner = { target: string; root: string; active: boolean } & (
  | { kind: "module" }
  | { kind: "research-project"; profile: ResearchProjectProfile }
);
export type Route = Owner & {
  destination: string;
  course: Course;
  singleSite: boolean;
  weekly?: WeeklyEvidence | null;
  confirm: () => Promise<void>;
};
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
  access?: Access | null;
  weekly?: { status: string; access: Access | null; error?: string };
};
export function reason(error: unknown) {
  return error instanceof Error && !("errno" in error)
    ? error.message
    : "Local evidence unavailable.";
}

export function uniqueCourses(text: string, libraryRoot: string) {
  const inventory = decode(text, settings, "NTULearn courses");
  if (inventory.libraryRoot !== libraryRoot)
    throw new Error("NTULearn library does not match the configured root.");
  const courses: Course[] = [];
  for (const entry of inventory.courses) {
    const destination = resolve(entry.destination);
    if (
      courses.some(
        (s) =>
          pathKey(s.key) === pathKey(entry.key) ||
          s.courseId === entry.courseId,
      )
    )
      throw new Error("Duplicate NTULearn course ID or key.");
    const key = pathKey(destination);
    if (
      courses.some(
        (s) =>
          isContainedBy(pathKey(s.destination), key) ||
          isContainedBy(key, pathKey(s.destination)),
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

async function owner(
  config: AcademicConfig,
  course: Course,
  target: string,
): Promise<Owner> {
  const [semester, code, extra] = target.split("/");
  if (!semester || !code || extra !== undefined)
    throw new Error("Expected semester/module or Research/folder.");
  if (semester === "Research") {
    const project = resolveConfiguredResearchProjects(config).find(
      (p) => p.folder === code,
    );
    if (!project) throw new Error("Research folder is not configured.");
    const { projectRoot: root } = await resolveConfiguredResearchProjectRoots(
      config,
      project.key,
      { requireProject: true },
    );
    const { definitionSource } = await readResearchProjectAuthority(root);
    if (
      !definitionSource ||
      validateResearchProjectDefinition(definitionSource, project).some(
        (f) => f.status !== "pass",
      ) ||
      readResearchProjectNtulearnCourseId(definitionSource) !== course.courseId
    )
      throw new Error("Research Definition and course ID disagree.");
    return {
      root,
      target: `Research/${project.key}`,
      active: project.status === "active",
      kind: "research-project",
      profile: project.profile ?? "generic",
    };
  }
  const { moduleRoot: root } = await resolveTarget(
    resolveConfiguredAuditTarget(config, semester, code),
  );
  const definition = await readSafeFile(
    root,
    writtenControlPaths.definition.split("/"),
    "Module Definition",
  );
  const errors = validateDefinition(definition, code, semester).findings.filter(
    (f) => f.status !== "pass",
  );
  if (errors.length) throw new Error(errors.map((f) => f.evidence).join(" "));
  return {
    root,
    target,
    active: semester === config.activeSemester,
    kind: "module",
  };
}

export async function importPlan(
  config: AcademicConfig,
  scheduled: boolean,
  site?: string,
) {
  const options = config.ntulearn;
  if (!options)
    throw new Error(
      "Set private NTULearn coursesPath, libraryRoot and bindings.",
    );
  const { bindings, libraryRoot } = options;
  if (
    isContainedBy(pathKey(config.driveMount), pathKey(libraryRoot)) ||
    isContainedBy(pathKey(libraryRoot), pathKey(config.driveMount))
  )
    throw new Error("Keep the private library separate from Drive.");
  if (
    (await realpath(libraryRoot)) !== libraryRoot ||
    !(await lstat(libraryRoot)).isDirectory()
  )
    throw new Error("Use an ordinary local NTULearn library.");
  const read = () => readNoFollow(options.coursesPath, 1024 * 1024);
  const before = await read();
  const courses = uniqueCourses(before, libraryRoot);
  if (scheduled && options.scheduledCourseIds) {
    const enrolled = new Set(options.scheduledCourseIds);
    if (
      courses.filter((c) => c.enabled).length !== enrolled.size ||
      courses.some(
        (c) =>
          enrolled.has(c.courseId) !== c.enabled ||
          (c.enabled && !Object.hasOwn(bindings, c.courseId)),
      )
    )
      throw new Error(
        "Scheduled sites differ from the approved course IDs. Reconcile the producer and private roster.",
      );
  }
  const sites: SiteReport[] = [],
    routes: Route[] = [];
  const confirm = async () => {
    if ((await read()) !== before)
      throw new Error("NTULearn configuration changed during inspection.");
  };
  if (site && !courses.some((c) => c.key === site))
    throw new Error("Unknown manual site key.");
  for (const course of courses) {
    if (site && course.key !== site) continue;
    const binding = Object.hasOwn(bindings, course.courseId)
      ? bindings[course.courseId]
      : undefined;
    const row = {
      key: course.key,
      siteId: course.siteId,
      target: binding?.module ?? course.module ?? course.key,
      destination: binding?.role ?? course.key,
    };
    if (scheduled && !course.enabled) {
      sites.push({ ...row, status: "excluded" });
      continue;
    }
    if (!course.module && !binding) {
      sites.push({ ...row, status: "collection-only" });
      continue;
    }
    try {
      if (!binding || course.module !== binding.module)
        throw new Error(
          "Undeclared or mismatched course ID and academic target.",
        );
      const destination = course.destination;
      if (
        !isContainedBy(libraryRoot, destination) ||
        libraryRoot === destination
      )
        throw new Error("Course is outside the private library.");
      const verifyRoot = async () => {
        if (
          (await realpath(destination)) !== destination ||
          !(await lstat(destination)).isDirectory()
        )
          throw new Error("Use an ordinary private collection directory.");
      };
      const target = await owner(config, course, binding.module);
      if (scheduled && !target.active)
        throw new Error(
          "An archived target cannot be enrolled in morning filing.",
        );
      try {
        await verifyRoot();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        let parent = dirname(destination);
        while (
          parent !== libraryRoot &&
          !(await lstat(parent).catch(() => null))
        )
          parent = dirname(parent);
        if ((await realpath(parent)) !== parent)
          throw new Error("Collection ancestor was redirected.");
      }
      routes.push({
        ...target,
        course,
        destination: binding.role,
        singleSite:
          Object.values(bindings).filter((b) => b.module === binding.module)
            .length === 1,
        confirm: async () => {
          await confirm();
          await verifyRoot();
          const next = await owner(config, course, binding.module);
          if (next.root !== target.root)
            throw new Error("Academic root changed during filing.");
        },
      });
    } catch (error) {
      sites.push({ ...row, status: "invalid", error: reason(error) });
    }
  }
  if (!site)
    for (const [id, b] of Object.entries(bindings))
      if (!courses.some((c) => c.courseId === id))
        sites.push({
          target: b.module,
          destination: b.role,
          status: "unconfigured",
          error: "Configured course ID is missing from inventory.",
        });
  return {
    sites,
    routes,
    courses,
    confirm,
    schedulePath: options.schedulePath,
  };
}
