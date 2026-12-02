import { isRecord } from "../conformance/value-shape.js";
import { sha256 } from "./codec.js";
import type {
  ExternalCatalogLock,
  PublicationNative,
} from "./native-contract.js";
import { validateMixedHistory } from "./native-policy-history.js";
import {
  createNativeSourceService,
  previewNativeSource,
} from "./native-source.js";
import { runtimeDirectory } from "./release.js";
import { validateHostInstallInput } from "./schema.js";
import { nativeValue, openStore, PublicationStore } from "./store.js";

export async function planEnrolledNativeSource(input: {
  binding: PublicationNative;
  lock: ExternalCatalogLock;
  enrollment: Record<string, unknown>;
  releaseSha256: string;
  inspect: boolean;
}) {
  const { binding, lock, enrollment, releaseSha256 } = input;
  const untilComplete = enrollment.role === "acquisition";
  const {
    recipe,
    registrationDigest,
    policyGenerationSha256,
    policyLedgerSha256,
    policyLedgerBytes,
  } = enrollment;
  if (
    typeof registrationDigest !== "string" ||
    typeof policyGenerationSha256 !== "string" ||
    typeof policyLedgerSha256 !== "string" ||
    typeof policyLedgerBytes !== "number" ||
    !Number.isSafeInteger(policyLedgerBytes) ||
    policyLedgerBytes < 1 ||
    policyLedgerBytes > 256 * 1024 ||
    !isRecord(recipe) ||
    !isRecord(recipe.acquisition) ||
    !binding.observeExternalCatalogBootstrap ||
    binding.beginExternalCatalogPolicyInterval ||
    (typeof binding.beginExternalCatalogAcquisitionInterval === "function") !==
      untilComplete ||
    binding.advanceExternalCatalogBootstrap
  )
    throw new Error("invalid-enrollment");
  const selection = {
    ...recipe.acquisition,
    deploymentRegistrationDigest: registrationDigest,
    expectedPriorGeneration: null,
  };
  if (
    !validateHostInstallInput(selection) ||
    selection.slots.length !== 1 ||
    !selection.slots[0]
  )
    throw new Error("invalid-enrollment");
  const request = {
    requestId: selection.requestId,
    sourceKey: selection.slots[0].sourceKey,
    expectedBinding: null,
  };
  if (untilComplete) {
    if (
      typeof enrollment.sourceRepresentationSeal !== "string" ||
      !/^[a-f0-9]{64}$/u.test(enrollment.sourceRepresentationSeal)
    )
      throw new Error("invalid-enrollment");
    const service = createNativeSourceService(undefined, {
      binding,
      lease: lock,
      releaseDigest: releaseSha256,
      requestId: request.requestId,
      policyLedgerBytes,
      policyLedgerSha256,
      registrationDigest,
      policyGenerationSha256,
      sourceRepresentationSeal: enrollment.sourceRepresentationSeal,
    });
    return input.inspect
      ? service.inspect({ kind: "request", requestId: request.requestId })
      : service.create(request);
  }
  const { anchor } = binding.observeExternalCatalogBootstrap(lock);
  let store: PublicationStore | undefined;
  try {
    const exclusions = nativeValue(
      binding.observeExclusionRoots({
        anchor,
        requiredRepositoryAndSourcePaths: [Buffer.from(runtimeDirectory)],
      }),
    );
    store = new PublicationStore(binding, anchor, exclusions, null);
    openStore(store, false, validateMixedHistory);
    if (
      sha256(store.read(store.ledger, policyLedgerBytes)) !== policyLedgerSha256
    )
      throw new Error("identity-changed");
    return previewNativeSource(
      store,
      releaseSha256,
      {
        requestId: selection.requestId,
        sourceKey: selection.slots[0].sourceKey,
        expectedBinding: null,
      },
      { registrationDigest, policyGenerationSha256 },
    );
  } finally {
    if (store) store.close();
    else nativeValue(binding.close(anchor.directory));
  }
}
