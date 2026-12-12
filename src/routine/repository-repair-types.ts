export interface RepositoryRepairReport {
  schemaVersion: 1;
  outcome: "healthy" | "merged" | "blocked" | "unchanged" | "busy";
  code?: string;
  fingerprint?: string;
  issue?: number;
  pullRequest?: number;
  head?: string;
  mergeCommit?: string;
  postmergeVerification?: "passed" | "blocked";
  rolloutVerification?: "passed" | "blocked";
  evidence?: string;
  candidateCleanup?: "released" | "retained";
  modelAttestation: "unverified";
}

export interface RepositoryCheckEvidence {
  passed: boolean;
  diagnosticsComplete?: boolean;
  digest: string;
  actions: {
    action: string;
    exitCode: number | null;
    outputSha256: string;
    failureSignature?: string;
    outputTruncated?: boolean;
    childInterrupted?: true;
  }[];
}

export interface RepositoryCandidate {
  root: string;
  fixtureRoot?: string;
  branch: string;
  base: string;
}

export interface RepositoryReview {
  head: string;
  reviewer: string;
  approved: boolean;
  findings: string[];
}

export interface RepositoryRequiredCheck {
  name: string;
  integrationId: number | null;
}

export interface RepositoryHostedCheck extends RepositoryRequiredCheck {
  kind: "run" | "status";
  head: string;
  state: "SUCCESS" | "INCOMPLETE";
}

export interface RepositoryPullRequestState {
  head: string;
  base: string;
  open: boolean;
  owned: boolean;
  ready: boolean;
  unresolvedThreads: number;
  protection: {
    base: string;
    rulesSha256: string;
    requiredChecks: RepositoryRequiredCheck[];
  } | null;
  checks: RepositoryHostedCheck[];
}

export interface RepositoryRepairPorts {
  snapshot(options?: { fastForward?: boolean }): Promise<{
    base: string;
    clean: boolean;
    baselineOnly: boolean;
    toolsDigest: string;
    fastForwardedFrom?: string;
  }>;
  createCandidate(input: {
    base: string;
    directory: string;
    branch: string;
  }): Promise<RepositoryCandidate>;
  releaseCandidate?(candidate: RepositoryCandidate): Promise<boolean>;
  checks(
    candidate: RepositoryCandidate,
    evidence: string,
  ): Promise<RepositoryCheckEvidence>;
  issue(fingerprint: string): Promise<number>;
  implement(candidate: RepositoryCandidate, evidence: string): Promise<void>;
  changes(
    candidate: RepositoryCandidate,
  ): Promise<{ paths: string[]; unsafeEntries: boolean; regression: boolean }>;
  commit(candidate: RepositoryCandidate): Promise<string>;
  review(
    candidate: RepositoryCandidate,
    head: string,
    evidence: string,
  ): Promise<RepositoryReview>;
  publish(input: {
    candidate: RepositoryCandidate;
    issue: number;
    fingerprint: string;
    head: string;
  }): Promise<number>;
  pullRequest(number: number): Promise<RepositoryPullRequestState | undefined>;
  landingProof(
    candidate: RepositoryCandidate,
    head: string,
    evidence: string,
  ): Promise<"passed" | "failed" | "native-review-required">;
  merge(number: number, head: string): Promise<string>;
  merged(number: number, head: string, merge: string): Promise<boolean>;
  conclude(input: {
    issue: number;
    fingerprint: string;
    pullRequest: number;
    mergeCommit: string;
    postmergeVerified: boolean;
    rolledOut: boolean;
  }): Promise<void>;
  rollout(
    candidate: RepositoryCandidate,
    originalBase: string,
    merge: string,
    evidence: string,
  ): Promise<{ postmergeVerified: boolean; rolledOut: boolean }>;
}
