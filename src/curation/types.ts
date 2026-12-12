import type { IncompleteCurationOutcome } from "./incomplete-curation-outcome.js";
import type { RecordedChecksum } from "./recorded-checksum.js";

export type CurationRegisterEvent = Record<string, unknown>;

export type CurationIdentity = "contract-v4" | "legacy";

export interface CurationItem {
  key: string;
  integration: string;
  sourceId: string;
  sourcePath: string;
  unnumberedPath: string;
  identity: CurationIdentity;
  checksum: RecordedChecksum | undefined;
  standing: CurationRegisterEvent;
}

export interface ObservedCurationSource {
  sourcePath: string;
  location: string;
  sha256: string;
  md5: string;
}

export interface ObservedModuleRegister {
  module: string;
  semester: string;
  register: string;
  integrations: readonly string[];
  sources: ReadonlyMap<string, ObservedCurationSource>;
  ambiguousSources: ReadonlySet<string>;
}

export interface UnresolvedCurationModule {
  module: string;
  semester: string;
  reason: string;
}

export interface CohortCurationRegisters {
  driveMount: string;
  stateRoot: string;
  modules: ObservedModuleRegister[];
  moduleRoots: Map<string, string>;
  unresolved: UnresolvedCurationModule[];
}

export type CurationIdentityState =
  | "contract-v4"
  | "migrating"
  | "changed"
  | "unprovable"
  | "missing-source";

export type CurationIdentityCounts = Record<CurationIdentityState, number>;

export interface PlannedCurationMigration {
  key: string;
  integration: string;
  sourcePath: string;
  sourceLocation: string;
  becomes: string;
  supersedes: string;
  recordedChecksum: string;
  sha256: string;
  line: string;
}

export interface CurationDiscrepancy {
  key: string;
  integration: string;
  sourcePath: string;
  state: Exclude<CurationIdentityState, "contract-v4" | "migrating">;
  evidence: string;
}

export interface ModuleCurationIdentityPlan {
  module: string;
  semester: string;
  legacyLines: number;
  counts: CurationIdentityCounts;
  migrations: PlannedCurationMigration[];
  discrepancies: CurationDiscrepancy[];
  blockers: string[];
  observedSha256: string;
}

export type CurationIdentityOutcome =
  | "contract-v4"
  | "legacy"
  | IncompleteCurationOutcome
  | "refused"
  | "partially-migrated";

export interface CurationIdentityPlan {
  outcome: Exclude<CurationIdentityOutcome, "refused" | "partially-migrated">;
  counts: CurationIdentityCounts;
  modules: ModuleCurationIdentityPlan[];
}

export interface CurationIdentityReport {
  schemaVersion: 1;
  command: "curation migrate";
  mode: "preview" | "apply";
  outcome: CurationIdentityOutcome;
  counts: CurationIdentityCounts;
  modules: Array<
    Omit<ModuleCurationIdentityPlan, "migrations" | "observedSha256"> & {
      migrations: Array<Omit<PlannedCurationMigration, "line">>;
    }
  >;
  unresolved: UnresolvedCurationModule[];
  appended: number;
  refusals: string[];
  journal?: string;
}
