import { sha256 } from "../checksum.js";
import { validateCurationRegister } from "../conformance/validate-curation-register.js";
import { incompleteCurationOutcome } from "./incomplete-curation-outcome.js";
import {
  closedCurationKeys,
  readCurationRegisterEvents,
  standingCurationItems,
  walkedCurationItems,
} from "./read-curation-register.js";
import {
  type ProvenChecksum,
  type RecordedChecksum,
  renderChecksum,
} from "./recorded-checksum.js";
import type {
  CurationDiscrepancy,
  CurationIdentityCounts,
  CurationIdentityPlan,
  CurationItem,
  ModuleCurationIdentityPlan,
  ObservedCurationSource,
  ObservedModuleRegister,
  PlannedCurationMigration,
} from "./types.js";

export function planCurationIdentityMigration(input: {
  modules: readonly ObservedModuleRegister[];
  now: string;
}): CurationIdentityPlan {
  const modules = [...input.modules]
    .sort((left, right) => left.module.localeCompare(right.module))
    .map((observed) => planModule(observed, input.now));
  const counts = emptyCounts();
  for (const module of modules) {
    for (const state of stateNames) counts[state] += module.counts[state];
  }
  return {
    outcome:
      incompleteCurationOutcome({ modules }) ??
      (counts.migrating > 0 ? "legacy" : "contract-v4"),
    counts,
    modules,
  };
}

const stateNames = [
  "contract-v4",
  "migrating",
  "changed",
  "unprovable",
  "missing-source",
] as const;

function emptyCounts(): CurationIdentityCounts {
  return {
    "contract-v4": 0,
    migrating: 0,
    changed: 0,
    unprovable: 0,
    "missing-source": 0,
  };
}

function planModule(
  observed: ObservedModuleRegister,
  now: string,
): ModuleCurationIdentityPlan {
  const base = {
    module: observed.module,
    semester: observed.semester,
    legacyLines: 0,
    counts: emptyCounts(),
    migrations: [],
    discrepancies: [],
    observedSha256: sha256(observed.register),
  };
  const finding = validateCurationRegister(observed.register);
  if (finding.status !== "pass") {
    return { ...base, blockers: [finding.evidence] };
  }
  const walked = walkedCurationItems(
    readCurationRegisterEvents(observed.register),
    observed.integrations,
  );
  const standing = standingCurationItems(walked);
  const closed = closedCurationKeys(walked);
  const open = (item: CurationItem): boolean => !closed.has(item.key);
  const items = standing.filter(open);
  // Closed entries still establish the checksum notation.
  const notation = registerNotation(standing);
  const counts = emptyCounts();
  const migrations: PlannedCurationMigration[] = [];
  const discrepancies: CurationDiscrepancy[] = [];
  for (const item of items) {
    const decided = decideItem(item, observed);
    counts[decided.state] += 1;
    if (decided.state === "migrating") {
      migrations.push(migration(item, decided, notation, now));
    } else if (decided.state !== "contract-v4") {
      discrepancies.push({
        key: item.key,
        integration: item.integration,
        sourcePath: item.sourcePath,
        state: decided.state,
        evidence: decided.evidence,
      });
    }
  }
  return {
    ...base,
    legacyLines: walked.filter(
      (item) => item.identity === "legacy" && open(item),
    ).length,
    counts,
    migrations,
    discrepancies,
    blockers: [],
  };
}

type DecidedItem =
  | { state: "contract-v4" }
  | {
      state: "migrating";
      source: ObservedCurationSource;
      recorded: ProvenChecksum;
    }
  | {
      state: "changed" | "unprovable" | "missing-source";
      evidence: string;
    };

// A changed source needs a new curation decision.
function decideItem(
  item: CurationItem,
  observed: ObservedModuleRegister,
): DecidedItem {
  if (item.identity === "contract-v4") return { state: "contract-v4" };
  if (observed.ambiguousSources.has(item.key)) {
    return {
      state: "unprovable",
      evidence: `Two files in the mirror answer to ${item.key}, so which of them the standing line decided cannot be told from the register.`,
    };
  }
  const source = observed.sources.get(item.key);
  if (source === undefined) {
    return {
      state: "missing-source",
      evidence: `Nothing in the mirror answers to ${item.key}, so this pass can compute no sha-256 for it; the standing line and whatever it placed are left exactly as they are.`,
    };
  }
  const recorded = item.checksum;
  if (recorded === undefined || recorded.algorithm === "unrecognised") {
    return {
      state: "unprovable",
      evidence:
        "The standing line records no checksum this pass can compare, so nothing proves its decision was made about the bytes now on the mount.",
    };
  }
  return observedDigest(recorded, source) === recorded.value
    ? { state: "migrating", source, recorded }
    : {
        state: "changed",
        evidence: `The source bytes no longer match the ${recorded.algorithm} the standing line recorded, so this is an update arrival for the curation pass to decide rather than an identity to carry forward.`,
      };
}

function observedDigest(
  recorded: ProvenChecksum,
  source: ObservedCurationSource,
): string {
  return recorded.algorithm === "md5" ? source.md5 : source.sha256;
}

function migration(
  item: CurationItem,
  decided: Extract<DecidedItem, { state: "migrating" }>,
  notation: RecordedChecksum["notation"],
  now: string,
): PlannedCurationMigration {
  const checksum = renderChecksum("sha256", decided.source.sha256, notation);
  const event = {
    ...item.standing,
    schema_version: 3,
    source_id: item.unnumberedPath,
    source_path: decided.source.sourcePath,
    checksum,
    evidence: `Identity migration to contract v4: the unnumbered source path and the sha-256 of the source bytes. The ${decided.recorded.algorithm} the superseded line recorded still matches those bytes, so its decision stands and is carried forward unchanged.`,
    timestamp: now,
    supersedes: item.sourceId,
  };
  return {
    key: item.key,
    integration: item.integration,
    sourcePath: item.sourcePath,
    sourceLocation: decided.source.location,
    becomes: item.unnumberedPath,
    supersedes: item.sourceId,
    recordedChecksum: decided.recorded.value,
    sha256: decided.source.sha256,
    line: JSON.stringify(event),
  };
}

// Arrival matching compares the recorded checksum string, including its prefix.
function registerNotation(
  items: readonly CurationItem[],
): RecordedChecksum["notation"] {
  return items.some(
    (item) =>
      item.identity === "contract-v4" && item.checksum?.notation === "prefixed",
  )
    ? "prefixed"
    : "bare";
}
