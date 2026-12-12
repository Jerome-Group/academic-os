import type { PinnedDocumentName } from "../contract/pinned-documents.js";

export type PinnedCopyState = "current" | "stale" | "missing";

export interface ObservedModuleCopies {
  module: string;
  semester: string;
  controls: Partial<Record<PinnedDocumentName, string>>;
}

export interface PinnedCopyRewrite {
  module: string;
  semester: string;
  document: PinnedDocumentName;
  path: string;
  state: Exclude<PinnedCopyState, "current">;
  evidence: string;
  observedSha256: string | null;
  expected: string;
}

export type PinnedRefreshOutcome =
  | PinnedCopyState
  | "incomplete"
  | "refused"
  | "partially-rewritten";

export interface UnresolvedModule {
  module: string;
  semester: string;
  reason: string;
}

export interface PinnedRefreshReport {
  schemaVersion: 1;
  command: "pinned refresh";
  mode: "preview" | "apply";
  outcome: PinnedRefreshOutcome;
  counts: Record<PinnedCopyState, number>;
  rewrites: Array<Omit<PinnedCopyRewrite, "expected" | "observedSha256">>;
  unresolved: UnresolvedModule[];
  rewritten: number;
  refusals: string[];
  journal?: string;
}

export interface PinnedRefreshPlan {
  outcome: PinnedCopyState;
  counts: Record<PinnedCopyState, number>;
  rewrites: PinnedCopyRewrite[];
}

export interface CohortPinnedCopies {
  driveMount: string;
  stateRoot: string;
  modules: ObservedModuleCopies[];
  moduleRoots: Map<string, string>;
  unresolved: UnresolvedModule[];
}
