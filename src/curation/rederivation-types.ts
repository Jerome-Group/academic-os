import type { IncompleteCurationOutcome } from "./incomplete-curation-outcome.js";
import type { CurationRegisterEvent } from "./types.js";

// One batch shares a source ID and timestamp. Only its last version is current.
export interface StandingCuratedLine {
  destination: string;
  // A missing source digest leaves the destination independently observable.
  recordedSha256: string | undefined;
}

export interface CurationSplitCandidate {
  key: string;
  integration: string;
  sourceId: string;
  unnumberedPath: string;
  sourcePath: string;
  timestamp: string;
  identity: "contract-v4" | "legacy";
  notation: "bare" | "prefixed";
  standing: CurationRegisterEvent;
  lines: StandingCuratedLine[];
}

export interface ObservedRederivationSource {
  location: string;
  sourcePath: string;
  sha256: string;
}

export interface ObservedModuleRederivation {
  module: string;
  semester: string;
  register: string;
  integrations: readonly string[];
  sources: ReadonlyMap<string, ObservedRederivationSource>;
  artifacts: ReadonlyMap<string, string>;
}

export interface CohortCurationRederivations {
  driveMount: string;
  stateRoot: string;
  modules: ObservedModuleRederivation[];
  moduleRoots: Map<string, string>;
  unresolved: Array<{ module: string; semester: string; reason: string }>;
}

export type CurationSplitState =
  | "settled"
  | "rederiving"
  | "changed"
  | "legacy-identity"
  | "unprovable"
  | "missing-source";

export type CurationSplitCounts = Record<CurationSplitState, number>;

export interface PlannedCurationRederivation {
  key: string;
  integration: string;
  sourcePath: string;
  sourceLocation: string;
  supersedes: string;
  sha256: string;
  derived: string[];
  copies: string[];
  unreadable: string[];
  missing: string[];
  observedArtifacts: ReadonlyArray<{
    location: string;
    sha256: string | undefined;
  }>;
  line: string;
}

export interface CurationSplitDiscrepancy {
  key: string;
  integration: string;
  sourcePath: string;
  state: Exclude<CurationSplitState, "settled" | "rederiving">;
  evidence: string;
}

export interface ModuleCurationRederivationPlan {
  module: string;
  semester: string;
  counts: CurationSplitCounts;
  rederivations: PlannedCurationRederivation[];
  discrepancies: CurationSplitDiscrepancy[];
  blockers: string[];
  observedSha256: string;
}

export interface CurationRederivationPlan {
  outcome: Exclude<
    CurationRederivationOutcome,
    "refused" | "partially-corrected"
  >;
  counts: CurationSplitCounts;
  modules: ModuleCurationRederivationPlan[];
}

export type CurationRederivationOutcome =
  | "settled"
  | "split"
  | IncompleteCurationOutcome
  | "refused"
  | "partially-corrected";

export interface CurationRederivationReport {
  schemaVersion: 1;
  command: "curation rederive";
  mode: "preview" | "apply";
  outcome: CurationRederivationOutcome;
  counts: CurationSplitCounts;
  modules: Array<
    Omit<ModuleCurationRederivationPlan, "rederivations" | "observedSha256"> & {
      rederivations: Array<
        Omit<PlannedCurationRederivation, "line" | "observedArtifacts">
      >;
    }
  >;
  unresolved: CohortCurationRederivations["unresolved"];
  appended: number;
  refusals: string[];
  journal?: string;
}
