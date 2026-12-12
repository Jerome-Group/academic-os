import { sha256 } from "../checksum.js";
import { validateCurationRegister } from "../conformance/validate-curation-register.js";
import { incompleteCurationOutcome } from "./incomplete-curation-outcome.js";
import {
  closedCurationKeys,
  readCurationRegisterEvents,
  walkedCurationItems,
} from "./read-curation-register.js";
import { curationSplitCandidates } from "./read-curation-splits.js";
import { renderChecksum } from "./recorded-checksum.js";
import type {
  CurationRederivationPlan,
  CurationSplitCandidate,
  CurationSplitCounts,
  CurationSplitDiscrepancy,
  CurationSplitState,
  ModuleCurationRederivationPlan,
  ObservedModuleRederivation,
  ObservedRederivationSource,
  PlannedCurationRederivation,
  StandingCuratedLine,
} from "./rederivation-types.js";

export function planCurationRederivation(input: {
  modules: readonly ObservedModuleRederivation[];
  now: string;
}): CurationRederivationPlan {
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
      (counts.rederiving > 0 ? "split" : "settled"),
    counts,
    modules,
  };
}

const stateNames = [
  "settled",
  "rederiving",
  "changed",
  "legacy-identity",
  "unprovable",
  "missing-source",
] as const;

function emptyCounts(): CurationSplitCounts {
  return {
    settled: 0,
    rederiving: 0,
    changed: 0,
    "legacy-identity": 0,
    unprovable: 0,
    "missing-source": 0,
  };
}

function planModule(
  observed: ObservedModuleRederivation,
  now: string,
): ModuleCurationRederivationPlan {
  const base = {
    module: observed.module,
    semester: observed.semester,
    counts: emptyCounts(),
    rederivations: [],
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
  const closed = closedCurationKeys(walked);
  const counts = emptyCounts();
  const rederivations: PlannedCurationRederivation[] = [];
  const discrepancies: CurationSplitDiscrepancy[] = [];
  for (const candidate of curationSplitCandidates(walked)) {
    if (closed.has(candidate.key)) continue;
    const decided = decideCandidate(candidate, observed);
    counts[decided.state] += 1;
    if (decided.state === "rederiving") {
      rederivations.push(rederivation(candidate, decided, now));
    } else if (decided.state !== "settled") {
      discrepancies.push({
        key: candidate.key,
        integration: candidate.integration,
        sourcePath: candidate.sourcePath,
        state: decided.state,
        evidence: decided.evidence,
      });
    }
  }
  return { ...base, counts, rederivations, discrepancies, blockers: [] };
}

type SortedDestinations = {
  derived: string[];
  copies: string[];
  unreadable: string[];
  missing: string[];
  observedArtifacts: PlannedCurationRederivation["observedArtifacts"];
};

type DecidedCandidate =
  | { state: "settled" }
  | ({
      state: "rederiving";
      source: ObservedRederivationSource;
    } & SortedDestinations)
  | {
      state: Exclude<CurationSplitState, "settled" | "rederiving">;
      evidence: string;
    };

// An updated source needs a fresh placement decision. Migrate legacy identities first.
function decideCandidate(
  candidate: CurationSplitCandidate,
  observed: ObservedModuleRederivation,
): DecidedCandidate {
  if (candidate.identity === "legacy") {
    return {
      state: "legacy-identity",
      evidence: `The standing batch is keyed by ${candidate.sourceId} rather than by its unnumbered source path, so a line appended under contract-v4 identity would stand beside it rather than supersede it. Run curation migrate first.`,
    };
  }
  const source = observed.sources.get(candidate.key);
  if (source === undefined) {
    return {
      state: "missing-source",
      evidence: `Nothing in the mirror answers to ${candidate.key}, so this pass can compute no sha-256 to tell a copy from a cut; the standing lines and everything they placed are left exactly as they are.`,
    };
  }
  const comparable = candidate.lines
    .map(({ recordedSha256 }) => recordedSha256)
    .filter((digest) => digest !== undefined);
  if (comparable.length === 0) {
    return {
      state: "unprovable",
      evidence:
        "No line of the standing batch records a sha-256 this pass can compare, so nothing proves the batch was decided about the bytes now on the mount.",
    };
  }
  const disagreeing = comparable.filter((digest) => digest !== source.sha256);
  if (disagreeing.length > 0) {
    return {
      state: "changed",
      evidence: `The source bytes no longer match the sha-256 ${disagreeing.length} of ${comparable.length} standing lines recorded, so this is an update arrival for the curation walk to decide rather than a split to correct.`,
    };
  }
  const sorted = sortDestinations(candidate.lines, observed, source);
  if (sorted.derived.length === 0) return { state: "settled" };
  // Without a whole copy, a split is indistinguishable from an annotated original.
  if (sorted.copies.length === 0) {
    return {
      state: "unprovable",
      evidence: `No destination in the standing batch holds the source's own bytes, so this pass cannot tell ${sorted.derived.length} artifacts cut out of the source from a copy of it that was placed and then worked on. Closing the item would retire the standing divergence MF-CURATION-002 reports.`,
    };
  }
  return { state: "rederiving", source, ...sorted };
}

// Classify each destination independently. A missing artifact cannot support a derived entry.
function sortDestinations(
  lines: readonly StandingCuratedLine[],
  observed: ObservedModuleRederivation,
  source: ObservedRederivationSource,
): SortedDestinations {
  const derived = new Set<string>();
  const copies = new Set<string>();
  const unreadable = new Set<string>();
  const missing = new Set<string>();
  for (const line of lines) {
    if (line.recordedSha256 === undefined) unreadable.add(line.destination);
    const observedSha256 = observed.artifacts.get(line.destination);
    if (observedSha256 === undefined) {
      missing.add(line.destination);
    } else if (observedSha256 === source.sha256) {
      copies.add(line.destination);
    } else {
      derived.add(line.destination);
    }
  }
  return {
    derived: [...derived].sort(),
    copies: [...copies].sort(),
    unreadable: [...unreadable].sort(),
    missing: [...missing].sort(),
    observedArtifacts: [...new Set(lines.map(({ destination }) => destination))]
      .sort()
      .map((location) => ({
        location,
        sha256: observed.artifacts.get(location),
      })),
  };
}

// Copying the superseded event would leak its destination into a rederived event.
function rederivation(
  candidate: CurationSplitCandidate,
  decided: Extract<DecidedCandidate, { state: "rederiving" }>,
  now: string,
): PlannedCurationRederivation {
  const supersedes = `${candidate.sourceId}@${candidate.timestamp}`;
  const event = {
    schema_version: 3,
    source_id: candidate.unnumberedPath,
    integration: candidate.integration,
    role: candidate.standing.role,
    source_path: decided.source.sourcePath,
    checksum: renderChecksum(
      "sha256",
      decided.source.sha256,
      candidate.notation,
    ),
    decision: "rederived",
    derived: decided.derived,
    evidence: `MF-CURATION-005: one source worked into ${decided.derived.length} artifacts was recorded as a curated line apiece, so every walk compared each artifact against the whole source and reported a divergence the work itself put there. The superseded batch stays as the record of what was decided when.${copiesClause(decided.copies)}`,
    timestamp: now,
    supersedes,
  };
  return {
    key: candidate.key,
    integration: candidate.integration,
    sourcePath: candidate.sourcePath,
    sourceLocation: decided.source.location,
    supersedes,
    sha256: decided.source.sha256,
    derived: decided.derived,
    copies: decided.copies,
    unreadable: decided.unreadable,
    missing: decided.missing,
    observedArtifacts: decided.observedArtifacts,
    line: JSON.stringify(event),
  };
}

function copiesClause(copies: readonly string[]): string {
  return copies.length === 0
    ? ""
    : ` ${copies.join(", ")} holds the source's own bytes and stays curated.`;
}
