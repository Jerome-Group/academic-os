import type { IncompleteCurationOutcome } from "./incomplete-curation-outcome.js";
import type { RecordedChecksum } from "./recorded-checksum.js";

// Interpret nullable optional fields on read. Preserve unknown fields in superseding events.
export type CurationRegisterEvent = Record<string, unknown>;

// Legacy Drive IDs and MD5 cannot join a v4 arrival keyed by unnumbered path and SHA-256.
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
  // Importer-relative path after any upstream renumbering.
  sourcePath: string;
  // Module-relative path to the same bytes.
  location: string;
  sha256: string;
  md5: string;
}

export interface ObservedModuleRegister {
  module: string;
  semester: string;
  register: string;
  // Register integration keys differ from importer directory names.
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
  // Count superseded lines separately from current items.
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
