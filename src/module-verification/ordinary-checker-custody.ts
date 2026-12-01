import { fileURLToPath } from "node:url";
import { isRecord, nonEmptyString } from "../conformance/value-shape.js";
import type {
  CheckedFormalRecord,
  MathematicalReview,
} from "../controls/generated/module-verification-1.js";
import { readBinding } from "./evaluation-bytes.js";
import { FixedAcceptanceFiles } from "./fixed-acceptance-files.js";
import { requireOrdinaryCorrespondence } from "./ordinary-checker-correspondence.js";
import {
  readOrdinaryObject,
  requireOrdinaryCheckerProof,
} from "./ordinary-checker-proof.js";
import {
  type Binding,
  malformed,
  parseVerification,
  requireBinding,
  valueBinding,
} from "./packets.js";

const fixedRoot = fileURLToPath(
  new URL(
    "../../../module-verification-ordinary-checker-acceptance",
    import.meta.url,
  ),
);
const tupleFields = [
  "claim",
  "proof",
  "request",
  "response",
  "context",
  "release",
] as const;
type Target = Record<(typeof tupleFields)[number], Binding> & { check: string };

export function loadOrdinaryCheckerCustody() {
  const files = FixedAcceptanceFiles.load({
    root: fixedRoot,
    protocol: "module-verification-ordinary-checker-custody/1",
    anchorSubject: "fixed ordinary checker custody anchor",
  });
  if (!files?.accepted) {
    files?.requireCurrent();
    return undefined;
  }
  const manifest = readOrdinaryObject(
    files,
    files.accepted,
    "ordinary checker manifest",
  );
  if (
    manifest.protocol !== "accepted-module-verification-ordinary-checks/1" ||
    !Array.isArray(manifest.entries) ||
    manifest.entries.length === 0
  )
    malformed("Invalid accepted ordinary checker manifest.");
  const entries = new Map<string, Binding>();
  for (const entry of manifest.entries) {
    if (!isRecord(entry) || !nonEmptyString(entry.check))
      malformed("Invalid ordinary checker selection.");
    const claim = readBinding(entry.claim);
    const key = selectionKey(claim, entry.check);
    if (entries.has(key)) malformed("Duplicate ordinary checker selection.");
    entries.set(key, readBinding(entry.receipt));
  }
  files.requireCurrent();
  return {
    requireCurrent: () => files.requireCurrent(),
    checked(
      target: Target,
      reviewContextId: string,
      review: MathematicalReview,
    ): boolean {
      const selected = entries.get(selectionKey(target.claim, target.check));
      if (!selected) return false;
      const receipt = readOrdinaryObject(
        files,
        selected,
        "ordinary checker receipt",
      );
      if (
        receipt.protocol !== "module-verification-ordinary-checker-receipt/1" ||
        receipt.check !== target.check
      )
        malformed("The ordinary checker receipt targets another check.");
      for (const field of tupleFields)
        requireBinding(
          "ordinary checker receipt " + field,
          target[field],
          readBinding(receipt[field]),
          "stale-input",
        );
      const record = parseVerification<CheckedFormalRecord>(
        receipt.record,
        "CheckedFormalRecord",
      );
      if (record.check !== target.check)
        malformed("The checked theorem targets another check.");
      const source = readBinding(receipt.source);
      const proof = requireOrdinaryCheckerProof({ files, source, record });
      requireOrdinaryCorrespondence({
        files,
        target: target.request,
        runClaim: target.claim,
        runProof: target.proof,
        source,
        record,
        review,
        reviewContextId,
        inspection: proof.inspection,
        hypotheses: proof.observed.hypotheses,
      });
      files.requireCurrent();
      return true;
    },
  };
}

function selectionKey(claim: Binding, check: string): string {
  return valueBinding({ claim, check }).byteSha256;
}
