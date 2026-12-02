import assert from "node:assert/strict";
import { writtenControlPaths } from "../../src/conformance/control-paths.js";
import type {
  readHistoricalArtifactPlanAcceptance,
  readHistoricalSourceReceipt,
} from "../../src/controls-publication/index.js";
import {
  digest,
  encodeCanonicalJson,
  sha256,
} from "../../src/controls/canonical-json.js";
import { compileNativeArtifactPlan } from "../../src/migration/native-artifact-plan/compile.js";
import { request } from "../naming/fixtures.js";

type Receipt = ReturnType<typeof readHistoricalSourceReceipt>;
type Acceptance = ReturnType<typeof readHistoricalArtifactPlanAcceptance>;
type PlannedEvidence = Receipt["destination"]["planned"];

const hash = (value: string) => sha256(Buffer.from(value));
const pathHex = (value: string) => Buffer.from(value).toString("hex");
const b64 = (value: Uint8Array) => Buffer.from(value).toString("base64");
const json64 = (value: unknown) => b64(encodeCanonicalJson(value));
const policy = "darwin-native-provenance-accounted/1";

export function syntheticSourceReceipt(): Receipt {
  const directory = {
    kind: "directory",
    volumeUuid: "synthetic-volume",
    device: "1",
    inode: "2",
    birthtimeNs: "3",
  } as const;
  const claim = {
    claimId: hash("synthetic claim"),
    generatedClaimRecordDigest: hash("synthetic claim record"),
    location: {
      parentClaimId: hash("synthetic parent claim"),
      rawNameBase64: b64(Buffer.from("synthetic-name")),
    },
  };
  function sealed(
    purpose: PlannedEvidence["purpose"],
    format: PlannedEvidence["format"],
  ): Receipt["destination"] {
    const evidenceId = hash(purpose);
    return {
      kind: "sealed",
      planned: {
        kind: "planned",
        evidenceId,
        purpose,
        format,
        byteLength: "1",
        sha256: hash(`synthetic ${purpose} bytes`),
        chunkCount: 1,
      },
      index: {
        kind: "owned-blob",
        evidenceId,
        claim: { ...claim, object: { ...directory, kind: "regular" } },
        byteLength: "1",
        sha256: hash(`synthetic ${purpose} index`),
      },
    };
  }
  const sourceBefore = sealed("source-before", "native-representation/1");
  return {
    schema: "native-source-receipt/1",
    scope: {
      requestId: "synthetic-acquisition",
      intentDigest: hash("synthetic intent"),
      candidateId: `native-${hash("synthetic candidate")}`,
      attemptId: hash("synthetic attempt"),
      attemptNumber: 1,
    },
    source: {
      sourceKey: "synthetic-source",
      policyGenerationDigest: hash("synthetic policy"),
      deploymentDigest: hash("synthetic deployment"),
      exclusionsDigest: hash("synthetic exclusions"),
      ancestryDigest: hash("synthetic ancestry"),
      root: directory,
      manifest: sourceBefore.planned,
      bindingDigest: hash("synthetic binding"),
      observation: "two-pass-non-atomic-quiescence-required",
      originalProvenance: "unknown",
    },
    sourceBefore,
    sourceAfter: sealed("source-after", "native-representation/1"),
    destination: sealed("destination", "native-representation/1"),
    differences: sealed("differences", "native-differences/1"),
    claims: sealed("claims", "native-claims/1"),
    plan: sealed("operation-plan", "native-plan/1"),
    envelope: { ...claim, object: directory },
    payloadRootClaimId: hash("synthetic payload root"),
    policy,
    preservation: "exact",
    releaseDigest: hash("synthetic acquisition release"),
    mechanismDigest: hash("synthetic mechanism"),
    promotionIntentDigest: hash("synthetic promotion"),
    stagingBarrierDigest: hash("synthetic staging barrier"),
    finalBarrierDigest: hash("synthetic final barrier"),
    originalProvenance: "unknown",
    externalSource: "historical-not-current",
    readiness: "immutable-migration-source-only",
  };
}

export type ArchivedFixtureFile = {
  path: string;
  text: string;
  reason: "reserved-control" | "unchanged-material";
};

export function syntheticHistoricalArchive(
  files: readonly ArchivedFixtureFile[],
  receipt: unknown = syntheticSourceReceipt(),
  extraDirectories: readonly string[] = [],
) {
  const native = syntheticSourceReceipt();
  const naming = request([]);
  const directories = new Set(["", ...extraDirectories]);
  for (const { path } of files) {
    const parts = path.split("/");
    for (let length = 1; length < parts.length; length++)
      directories.add(parts.slice(0, length).join("/"));
  }
  const members = [
    ...[...directories].map((path) => ({
      kind: "directory",
      pathHex: pathHex(path),
    })),
    ...files.map(({ path, text }) => ({
      kind: "regular",
      pathHex: pathHex(path),
      byteLength: Buffer.byteLength(text),
      byteSha256: hash(text),
    })),
  ].sort((a, b) =>
    Buffer.compare(Buffer.from(a.pathHex), Buffer.from(b.pathHex)),
  );
  const source = {
    rootId: hash("synthetic copied root"),
    admissionSha256: hash("synthetic admission"),
    receiptSha256: digest(receipt),
    manifestSha256: digest(members),
    preservationPolicySha256: digest({
      schema: "native-artifact-plan-preservation-policy/1",
      policy,
    }),
    members,
  };
  const destination = {
    rootId: hash("synthetic destination root"),
    headSha256: null,
    occupiedPaths: [],
  };
  const planInput = encodeCanonicalJson({
    schemaVersion: 2,
    source,
    destination,
    naming,
    retain: files.map(({ path, reason }) => ({
      pathHex: pathHex(path),
      reason,
      evidence: ["synthetic archived disposition"],
    })),
  });
  const sourceSha256 = digest(source);
  const destinationSha256 = digest(destination);
  const compiled = compileNativeArtifactPlan(planInput, {
    sourceSha256,
    destinationSha256,
  });
  assert.equal(compiled.outcome, "compiled");
  if (compiled.outcome !== "compiled")
    throw new Error("Synthetic plan refused.");
  const binding: Acceptance["approvalBinding"] = {
    encoding: "academic-os-native-artifact-plan-approval/1",
    scope: "isolated-genesis-acceptance-only",
    requestId: "synthetic-acceptance",
    releaseDigest: hash("synthetic acceptance release"),
    catalog: {
      hostSha256: hash("synthetic host"),
      ledgerClaimSha256: hash("synthetic ledger"),
    },
    packet: { byteLength: planInput.byteLength, byteSha256: sha256(planInput) },
    planVersion: 2,
    planSha256: compiled.planSha256,
    module: { id: naming.module.module, code: naming.module.moduleCode },
    source: {
      candidateId: native.scope.candidateId,
      admissionSha256: source.admissionSha256,
      receiptSha256: source.receiptSha256,
      copiedManifestSha256: native.destination.planned.sha256,
      observationSha256: sourceSha256,
    },
    destination: {
      candidateId: `candidate-${hash("synthetic destination candidate")}`,
      admissionSha256: hash("synthetic destination admission"),
      observationSha256: hash("synthetic destination observation"),
      projectionSha256: destinationSha256,
      expectedHeadSha256: null,
    },
  };
  const acceptance: Acceptance = {
    schemaVersion: 3,
    kind: "native-artifact-plan-accepted",
    approvalBinding: binding,
    approvalBindingSha256: digest(binding),
  };
  return {
    identity: naming.module,
    acceptance,
    packet: {
      schemaVersion: 1,
      sourceSha256,
      destinationSha256,
      planSha256: compiled.planSha256,
      planInputBase64: b64(planInput),
      acceptanceRecordBase64: json64(acceptance),
      receiptBase64: json64(receipt),
      identityBase64: json64(naming.module),
    },
  };
}

const definition = `schema_version: 2
contract_version: 4
module: {code: MH2100, title: Synthetic Module}
offering: {academic_year: 2025-2026, semester: 1, status: past}
structure:
  tutorials: {layout: flat}
  assessments:
    quizzes: {enabled: false}
    tests: {enabled: unknown}
    assignments: {enabled: false}
  projects: {enabled: false}
  labs: {enabled: false}
  resource_categories: []
sources:
  ntulearn:
    - {role: primary, destination: NTULearn, evidence: [archived]}
evidence:
  archived: {source: Synthetic declaration, checked_at: 2025-09-08}
exceptions: []
`;

function syntheticProfile(assessmentRows: number): string {
  return `# MH2100 — Synthetic Module

## Offering
| Field | Value | Evidence |
| --- | --- | --- |
| Academic year | 2025-2026 | Synthetic |
| Semester | 1 | Synthetic |

## Scope
Synthetic scope declaration.

## Teaching Structure
Synthetic teaching declaration.

## Assessment Structure
| Component | Weight | Timing | Evidence |
| --- | --- | --- | --- |
${"| A | unknown | unknown | Synthetic |\n".repeat(assessmentRows)}
## Source Authority
| Rank | Source | Role | Governs | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Synthetic | issued | topics | Synthetic |

## Workspaces
| Workspace | Purpose | Pointer |
| --- | --- | --- |
| Synthetic | Study | Synthetic |

## Known Gaps
| Gap | Consequence | Next evidence |
| --- | --- | --- |
| Synthetic | Unresolved | Synthetic |
`;
}

export function syntheticHistoricalControllers({
  assessmentRows = 1,
  extra = [],
  extraDirectories = [],
  receipt = syntheticSourceReceipt(),
}: {
  assessmentRows?: number;
  extra?: ArchivedFixtureFile[];
  extraDirectories?: string[];
  receipt?: unknown;
} = {}) {
  const controllers = {
    definition,
    profile: syntheticProfile(assessmentRows),
    curation: "",
  };
  const entries: ArchivedFixtureFile[] = [
    {
      path: writtenControlPaths.definition,
      text: controllers.definition,
      reason: "reserved-control",
    },
    {
      path: writtenControlPaths.profile,
      text: controllers.profile,
      reason: "reserved-control",
    },
    {
      path: writtenControlPaths.curationRegister,
      text: controllers.curation,
      reason: "reserved-control",
    },
  ];
  const archive = syntheticHistoricalArchive(
    [...entries, ...extra],
    receipt,
    extraDirectories,
  );
  return {
    ...archive,
    controllers,
    packet: {
      ...archive.packet,
      controllers: {
        definition: b64(Buffer.from(controllers.definition)),
        profile: b64(Buffer.from(controllers.profile)),
        curation: "",
      },
    },
  };
}
