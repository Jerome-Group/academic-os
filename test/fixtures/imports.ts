import { randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, basename } from "node:path";
import { sha256 } from "../../src/checksum.js";
import type { AcademicConfig } from "../../src/config/index.js";

export type Course = {
  key: string;
  courseId: string;
  destination: string;
  enabled?: boolean;
  module?: string;
  items?: {
    id: string;
    path: string;
    body: string;
    kind?: "attachment" | "announcement" | "page";
  }[];
};
type Result = "complete" | "refused" | "failed" | "partial" | "running";
export const attachment = "Example/Slides.pdf";

export async function publishFixture(
  config: AcademicConfig,
  configPath: string,
  courses: Course[],
  results: Result[] = [],
  now = new Date(),
) {
  const inventory = courses.map(
    ({ key, courseId, destination, enabled, module }) => ({
      key,
      courseId,
      destination,
      enabled: enabled !== false,
      module: module ?? "Y2S1/MH2100",
    }),
  );
  const libraryRoot = join(config.stateRoot, "library");
  await mkdir(libraryRoot, { recursive: true });
  const options = {
    libraryRoot,
    bindings: Object.fromEntries(
      inventory.map((c) => [
        c.courseId,
        { module: c.module, role: basename(c.destination) },
      ]),
    ),
    coursesPath: join(config.stateRoot, "courses.json"),
    schedulePath: join(config.stateRoot, "latest.json"),
  };
  config.ntulearn = options;
  await writeFile(configPath, JSON.stringify(config));
  await writeFile(
    options.coursesPath,
    JSON.stringify({ courses: inventory, libraryRoot }),
  );
  const stamp = now.toISOString();
  const attempt = {
    schemaVersion: 2,
    producer: "ntulearn",
    attemptId: randomUUID(),
    startedAt: stamp,
    finishedAt: stamp,
  };
  const sites = [];
  for (const [index, course] of courses.entries()) {
    const { courseId, destination } = course;
    const siteId = sha256(courseId);
    const status = results[index] ?? "complete";
    const enabled = course.enabled !== false;
    if (enabled)
      await mkdir(join(destination, dirname(attachment)), { recursive: true });
    sites.push({
      siteId,
      destinationSha256: sha256(
        enabled ? await realpath(destination) : destination,
      ),
      status: enabled
        ? status === "running"
          ? "pending"
          : status
        : "excluded",
    });
    if (!enabled) continue;
    const material = course.items ?? [
      { id: "lecture-one", path: attachment, body: "example slides" },
    ];
    const entries = material.map(({ id, path, kind, body }) => ({
      kind: kind ?? "attachment",
      sourceIdentity: sha256(id),
      sha256: sha256(body),
      version: sha256(body),
      bytes: Buffer.byteLength(body),
      relativePath: path,
    }));
    const manifest = `${JSON.stringify({
      schemaVersion: 1,
      siteId,
      attemptId: attempt.attemptId,
      entries,
    })}\n`;
    const accepted = status === "complete" || status === "partial";
    if (accepted) {
      for (const { path, body } of material) {
        await mkdir(join(destination, dirname(path)), { recursive: true });
        await writeFile(join(destination, path), body);
      }
      await writeFile(
        join(destination, "Course.md"),
        `- Source: https://ntulearn.ntu.edu.sg/ultra/courses/${courseId}/outline\n`,
      );
      await writeFile(join(destination, "Source manifest.json"), manifest);
    }
    await writeFile(
      join(destination, "Sync status.json"),
      JSON.stringify({
        ...attempt,
        siteId,
        status,
        finishedAt: status === "running" ? null : stamp,
        lastSuccessfulAt:
          status === "complete"
            ? stamp
            : new Date(now.getTime() - 86400000).toISOString(),
        counts: {
          downloaded: 0,
          skipped: accepted
            ? entries.filter((e) => e.kind === "attachment").length
            : 0,
          uncopied: 0,
          markdown: accepted
            ? entries.filter((e) => e.kind !== "attachment").length
            : 0,
          failures: 0,
        },
        unread: status === "partial" ? ["announcements"] : [],
        manifestSha256: accepted ? sha256(manifest) : null,
        verification: accepted
          ? "passed"
          : status === "running"
            ? "pending"
            : "skipped",
      }),
    );
  }
  const complete = sites.filter((s) => s.status === "complete").length;
  const status = results.includes("running")
    ? "running"
    : complete === 0
      ? "failed"
      : complete === sites.filter((s) => s.status !== "excluded").length
        ? "complete"
        : "partial";
  const schedule = {
    ...attempt,
    sites,
    status,
    finishedAt: status === "running" ? null : stamp,
  };
  await writeFile(options.schedulePath, JSON.stringify(schedule));
  return { ...options, schedule };
}
export async function changeJson<T = Record<string, unknown>>(
  path: string,
  apply: (value: T) => void,
) {
  const parsed = JSON.parse(await readFile(path, "utf8"));
  apply(parsed);
  await writeFile(path, JSON.stringify(parsed));
}

export async function researchFixture(config: AcademicConfig) {
  config.research = {
    root: "Modules/Research",
    projects: {
      example: { folder: "Example", status: "active", profile: "ureca" },
    },
  };
  const project = join(config.driveMount, "Modules/Research/Example");
  await mkdir(join(project, "00 Project Admin"), { recursive: true });
  const path = join(project, "00 Project Admin/10 Project Definition.json");
  const bytes = JSON.stringify({
    contract_version: 4,
    project: {
      key: "example",
      folder: "Example",
      title: "Sample",
      status: "active",
    },
    profile: "ureca",
    evidence: { identity: "owner-supplied", confirmation: "unresolved" },
    imports: { ntulearn: { course_id: "_123_1" } },
  });
  await writeFile(path, bytes);
  return { project, path, bytes };
}
