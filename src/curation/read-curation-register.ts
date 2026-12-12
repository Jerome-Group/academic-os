import { isRecord } from "../conformance/value-shape.js";
import { normalizeCurationEventOptionals } from "./normalize-curation-event-optionals.js";
import { readRecordedChecksum } from "./recorded-checksum.js";
import type {
  CurationIdentity,
  CurationItem,
  CurationRegisterEvent,
} from "./types.js";
import { unnumberedSourcePath } from "./unnumbered-source-path.js";

export function readCurationRegisterEvents(
  source: string,
): CurationRegisterEvent[] {
  const lines = source.split(/\r?\n/u);
  if (lines.at(-1) === "") lines.pop();
  return lines.map((line, index) => {
    const event: unknown = JSON.parse(line);
    if (!isRecord(event)) {
      throw new TypeError(`Line ${index + 1} is not a JSON object.`);
    }
    return normalizeCurationEventOptionals(event);
  });
}

// Match integration keys such as ntulearn, even when the importer writes to NTULearn.
export function walkedCurationItems(
  events: readonly CurationRegisterEvent[],
  integrations: readonly string[],
): CurationItem[] {
  return events
    .map((event) => walkedItem(event, integrations))
    .filter((item): item is CurationItem => item !== undefined);
}

// Append order determines which decision stands.
export function standingCurationItems(
  items: readonly CurationItem[],
): CurationItem[] {
  return [...new Map(items.map((item) => [item.key, item])).values()];
}

// A withdrawn item no longer participates in the importer walk.
export function closedCurationKeys(
  items: readonly CurationItem[],
): ReadonlySet<string> {
  return new Set(
    standingCurationItems(items)
      .filter((item) => item.standing.decision === "withdrawn")
      .map((item) => item.key),
  );
}

function walkedItem(
  event: CurationRegisterEvent,
  integrations: readonly string[],
): CurationItem | undefined {
  const { integration, source_path: sourcePath, source_id: sourceId } = event;
  if (
    typeof integration !== "string" ||
    typeof sourcePath !== "string" ||
    typeof sourceId !== "string" ||
    sourcePath === "" ||
    sourceId === "" ||
    !integrations.includes(integration)
  ) {
    return undefined;
  }
  const unnumberedPath = unnumberedSourcePath(sourcePath);
  const checksum = readRecordedChecksum(event.checksum);
  return {
    key: `${integration}/${unnumberedPath}`,
    integration,
    sourceId,
    sourcePath,
    unnumberedPath,
    identity: eventIdentity(sourceId, unnumberedPath, checksum),
    checksum,
    standing: event,
  };
}

function eventIdentity(
  sourceId: string,
  unnumberedPath: string,
  checksum: ReturnType<typeof readRecordedChecksum>,
): CurationIdentity {
  return sourceId === unnumberedPath && checksum?.algorithm === "sha256"
    ? "contract-v4"
    : "legacy";
}
