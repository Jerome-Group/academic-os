import { dirname } from "node:path";
import { isRecord } from "../conformance/value-shape.js";
import { digest, sha256 } from "./codec.js";
import { runEnrolledGeneratedPublication } from "./enrolled-generated-publication.js";
import { readRoleInput } from "./enrolled-named-placement.js";
import { refuse } from "./failure.js";
import type { PublicationPlan } from "./generated/publication-contract-1.js";
import type {
  ExternalCatalogLock,
  PublicationNative,
} from "./native-contract.js";
import { enrolledPublicationOwner } from "./owner.js";
import type { PublicationStore } from "./store.js";

const sha = /^[a-f0-9]{64}$/u;
const candidatePattern = /^candidate-[a-f0-9]{64}$/u;
const pathPattern = /^\/[a-zA-Z0-9_. /-]+$/u;

export async function runEnrolledPublicationRuntime(input: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  releaseDigest: string;
  enrollment: Record<string, unknown>;
  action: "publish" | "inspect";
}) {
  const { binding, enrollment, releaseDigest, action } = input;
  const { publication, nativeLedgerEvents } = enrollment;
  if (
    !isRecord(publication) ||
    typeof publication.candidateId !== "string" ||
    !candidatePattern.test(publication.candidateId) ||
    typeof publication.requestId !== "string" ||
    typeof publication.bundlePath !== "string" ||
    !pathPattern.test(publication.bundlePath) ||
    typeof publication.bundleInode !== "string" ||
    !/^\d+$/u.test(publication.bundleInode) ||
    typeof publication.bundleBirthtimeNs !== "string" ||
    !/^\d+$/u.test(publication.bundleBirthtimeNs) ||
    typeof publication.bundleSha256 !== "string" ||
    !sha.test(publication.bundleSha256) ||
    typeof publication.destinationAdmissionSha256 !== "string" ||
    !sha.test(publication.destinationAdmissionSha256) ||
    typeof publication.destinationRootClaimSha256 !== "string" ||
    !sha.test(publication.destinationRootClaimSha256) ||
    !Array.isArray(publication.namedArtifactPlacements) ||
    publication.namedArtifactPlacements.length < 1 ||
    publication.namedArtifactPlacements.length > 6 ||
    typeof nativeLedgerEvents !== "number" ||
    !Number.isSafeInteger(nativeLedgerEvents) ||
    nativeLedgerEvents < 1 ||
    !binding.bindEnrolledPublicationPlan
  )
    throw new Error("invalid-enrollment");
  const {
    candidateId,
    requestId,
    bundlePath,
    bundleSha256,
    destinationAdmissionSha256,
    destinationRootClaimSha256,
    namedArtifactPlacements,
  } = publication;
  const prefixEvents = nativeLedgerEvents;
  const configure = binding.bindEnrolledPublicationPlan;
  const bundleBytes = await readRoleInput(
    bundlePath,
    {
      inode: publication.bundleInode,
      birthtimeNs: publication.bundleBirthtimeNs,
    },
    2 * 1024 * 1024,
  );
  if (
    bundleBytes.byteLength !== publication.bundleByteLength ||
    sha256(bundleBytes) !== bundleSha256
  )
    throw new Error("identity-changed");

  function requirePlan(plan: PublicationPlan) {
    if (
      plan.binding.requestId !== requestId ||
      plan.binding.candidateId !== candidateId ||
      plan.binding.releaseDigest !== releaseDigest ||
      plan.binding.inputBytes.byteSha256 !== bundleSha256 ||
      plan.binding.inputBytes.byteLength !== bundleBytes.byteLength ||
      plan.binding.expectedHead.kind !== "absent" ||
      plan.previousHead.kind !== "absent" ||
      plan.admissionByteSha256 !== destinationAdmissionSha256 ||
      !plan.namedArtifactPlacements ||
      digest(plan.namedArtifactPlacements) !==
        digest(namedArtifactPlacements) ||
      plan.nativeArtifactEffects.length !== 0 ||
      plan.generationId !==
        `generation-${digest({
          encoding: "academic-os-publication-request/1",
          binding: plan.binding,
          admission: destinationAdmissionSha256,
          previousHead: { kind: "absent" },
        })}`
    )
      refuse(
        "evidence-mismatch",
        "The ordinary publication plan differs from the installed V4 effect.",
      );
  }

  function validateScope(store: PublicationStore) {
    const created = store
      .mixedRecords()
      .findKind(
        "generated-candidate-admitted",
        (row) => row.candidateId === candidateId,
      );
    if (
      !created ||
      store.recordDigest(created) !== destinationAdmissionSha256 ||
      digest(created.root) !== destinationRootClaimSha256
    )
      refuse("root-replaced", "The generated admission or root claim differs.");
    const actual = store
      .mixedRecords()
      .ofKind("native-named-placement-settled");
    const observed = [];
    for (const settled of actual) {
      const ready = store.recordByDigest(settled.readySha256);
      const intent =
        ready?.kind === "native-named-placement-ready" &&
        store.recordByDigest(ready.intentSha256);
      if (
        !intent ||
        intent.kind !== "native-named-placement-intent" ||
        intent.binding.destinationAdmissionSha256 !==
          destinationAdmissionSha256 ||
        intent.binding.destinationRootClaimSha256 !== destinationRootClaimSha256
      )
        refuse(
          "evidence-mismatch",
          "The catalog includes another named placement authority.",
        );
      observed.push({
        requestId: intent.binding.requestId,
        settlementSha256: store.recordDigest(settled),
      });
    }
    if (digest(observed) !== digest(namedArtifactPlacements))
      refuse(
        "evidence-mismatch",
        "The exact ordered V4 settlement prefix differs.",
      );
    let position = 0;
    for (const row of store.mixedRecords()) {
      if (++position <= prefixEvents) continue;
      if (row.kind === "publication-plan") {
        requirePlan(row);
        continue;
      }
      if (
        row.schemaVersion === 1 &&
        "requestId" in row &&
        row.requestId === requestId &&
        (row.kind === "stage-claimed" || row.kind === "stage-reserved"
          ? row.purpose === "generation" || row.purpose === "retained-input"
          : [
              "directory-claimed",
              "file-claimed",
              "orphan-attempt",
              "temporary-reserved",
              "promotion-intent",
              "promotion-observed",
              "head-ready",
              "head-observed",
              "publication-intent",
              "receipt-ready",
              "settled",
            ].includes(row.kind))
      )
        continue;
      refuse(
        "unsafe-namespace",
        "An unrelated effect follows the fixed placement prefix.",
      );
    }
    if (position < prefixEvents)
      refuse("unsafe-namespace", "The full fixed placement prefix is absent.");
  }

  let configured = "";
  function bindPlan(store: PublicationStore) {
    const plan = store
      .mixedRecords()
      .findKind(
        "publication-plan",
        (row) => row.binding.requestId === requestId,
      );
    if (!plan) return;
    const planSha256 = store.recordDigest(plan);
    const intent = store
      .mixedRecords()
      .findKind(
        "publication-intent",
        (row) => row.requestId === requestId && row.planDigest === planSha256,
      );
    const receiptSha256 = intent?.pendingReceipt.byteSha256 ?? "";
    if (configured === planSha256 + receiptSha256) return;
    requirePlan(plan);
    if (!store.interval) throw new Error("unsafe-ancestry");
    const root = `.academic-os/control-generations/${plan.generationId}/`;
    const head = plan.files.find((file) => file.kind === "head");
    if (!head || head.path !== "00 Module Admin/00 Module.json")
      refuse("unsafe-namespace", "The V4 selector path differs.");
    const controls = plan.files.flatMap((file) => {
      if (file.kind !== "control" && file.kind !== "generation") return [];
      if (!file.path.startsWith(root))
        refuse("unsafe-namespace", "The V4 generation path differs.");
      return [
        {
          path: file.path.slice(root.length).split("/"),
          sha256: file.bytes.byteSha256,
        },
      ];
    });
    configure(store.interval, {
      generation: plan.generationId,
      receipt: `receipt-${planSha256}`,
      headSha256: head.bytes.byteSha256,
      receiptSha256,
      controls,
    });
    configured = planSha256 + receiptSha256;
  }

  const owner = enrolledPublicationOwner({
    ...input,
    requestId,
    bundleDirectory: dirname(bundlePath),
    validateScope,
    bindPlan,
  });
  return runEnrolledGeneratedPublication({
    action,
    enrollment,
    bundleBytes,
    owner,
  });
}
