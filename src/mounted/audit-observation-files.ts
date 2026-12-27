import { randomUUID } from "node:crypto";
import { link, mkdir, open, opendir, unlink } from "node:fs/promises";
import { basename, join } from "node:path";

import { OperationalError } from "../operational-error.js";
import type { HistoryDiagnostic, ObservationPublisher } from "./types.js";

interface ObservationFiles {
  temporaryPrefix: string;
  missing: string;
  interrupted: string;
  unreadable: string;
  publicationFailed: string;
}

type ObservationAdmission<T> =
  { observation: T } | { kind: HistoryDiagnostic["kind"]; message: string };

export async function readLatestObservation<T extends { observedAt: string }>(
  directory: string,
  files: ObservationFiles,
  admit: (value: unknown) => ObservationAdmission<T>,
): Promise<{ previous?: T; diagnostics: HistoryDiagnostic[] }> {
  const diagnostics: HistoryDiagnostic[] = [];
  const missing: HistoryDiagnostic = {
    kind: "missing-history",
    path: basename(directory),
    message: files.missing,
  };
  let entries: Awaited<ReturnType<typeof opendir>>;
  try {
    entries = await opendir(directory);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return { diagnostics: [missing] };
    }
    throw error;
  }
  let hasPublishedFile = false;
  let latest: { filename: string; observation: T } | undefined;
  for await (const entry of entries) {
    if (!entry.isFile()) continue;
    if (
      entry.name.startsWith(files.temporaryPrefix) &&
      entry.name.endsWith(".tmp")
    ) {
      diagnostics.push({
        kind: "interrupted-write",
        path: entry.name,
        message: files.interrupted,
      });
    }
    if (!entry.name.endsWith(".json")) continue;
    hasPublishedFile = true;

    let value: unknown;
    try {
      const file = await open(join(directory, entry.name), "r");
      try {
        value = JSON.parse(await file.readFile("utf8"));
      } finally {
        await file.close();
      }
    } catch {
      diagnostics.push({
        kind: "corrupt-history",
        path: entry.name,
        message: files.unreadable,
      });
      continue;
    }
    const admitted = admit(value);
    if (!("observation" in admitted)) {
      diagnostics.push({ ...admitted, path: entry.name });
      continue;
    }
    const { observation } = admitted;
    const order =
      latest === undefined
        ? 1
        : observation.observedAt.localeCompare(latest.observation.observedAt) ||
          latest.filename.localeCompare(entry.name);
    if (order > 0) latest = { filename: entry.name, observation };
  }
  if (!hasPublishedFile) diagnostics.push(missing);
  diagnostics.sort((left, right) =>
    `${left.kind}\u0000${left.path}`.localeCompare(
      `${right.kind}\u0000${right.path}`,
    ),
  );
  return latest === undefined
    ? { diagnostics }
    : { previous: latest.observation, diagnostics };
}

export async function appendObservationFile(
  directory: string,
  observation: { observedAt: string },
  files: ObservationFiles,
  publisher: ObservationPublisher = { publish: link },
): Promise<string> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const suffix = randomUUID();
  const timestamp = observation.observedAt.replaceAll(":", "-");
  const destination = join(directory, `${timestamp}--${suffix}.json`);
  const temporary = join(directory, `${files.temporaryPrefix}${suffix}.tmp`);
  try {
    const file = await open(temporary, "wx", 0o600);
    try {
      await file.writeFile(`${JSON.stringify(observation, null, 2)}\n`, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    await syncDirectory(directory);
    await publisher.publish(temporary, destination);
    await syncDirectory(directory);
    await unlink(temporary);
    await syncDirectory(directory);
    return destination;
  } catch {
    throw new OperationalError("operational-failure", files.publicationFailed);
  }
}

async function syncDirectory(directory: string): Promise<void> {
  const handle = await open(directory, "r");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}
