import assert from "node:assert/strict";
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const nativeModelCases = [
  {
    name: "mixed-admission",
    module: "MixedAdmission",
    broken: "none",
    invariants:
      "OnePermanentOwner RequestOwnerUnique ValidateCompleteHistoryBeforeEffects CompletedLookupPrecedesPending FreshInfeasibleHasNoStarter RuntimeVerifiedBeforeAccount CompletedReadonly FrozenCallerExpectationBeforeStarter UnrelatedPendingHasNoFreshStarter",
  },
  {
    name: "mixed-broken-namespace",
    module: "MixedAdmission",
    broken: "namespace",
    invariants: "RequestOwnerUnique",
    failure: "RequestOwnerUnique",
  },
  {
    name: "mixed-broken-history",
    module: "MixedAdmission",
    broken: "history",
    invariants: "ValidateCompleteHistoryBeforeEffects",
    failure: "ValidateCompleteHistoryBeforeEffects",
  },
  {
    name: "mixed-broken-pending",
    module: "MixedAdmission",
    broken: "pending",
    invariants: "CompletedLookupPrecedesPending",
    failure: "CompletedLookupPrecedesPending",
  },
  {
    name: "mixed-broken-suffix",
    module: "MixedAdmission",
    broken: "suffix",
    invariants: "FreshInfeasibleHasNoStarter",
    failure: "FreshInfeasibleHasNoStarter",
  },
  ...["registration", "policy"].map((kind) => ({
    name: `native-selector-${kind}`,
    module: "NativeSelectorMove",
    kind,
    broken: "none",
    invariants:
      "FrozenExpectedOld IntentBeforeSwap RecordedLocationReachable ArchiveBeforeMoveObserved SuccessRequiresSettledReceiptGraph RetainedAttemptsStay ReadonlyRequiresOwnedPendingPath",
    properties: "ReadonlyDoesNotMutate",
  })),
  {
    name: "mixed-broken-expected",
    module: "MixedAdmission",
    broken: "expected",
    invariants: "FrozenCallerExpectationBeforeStarter",
    failure: "FrozenCallerExpectationBeforeStarter",
  },
  {
    name: "native-broken-intent",
    module: "NativeSelectorMove",
    kind: "policy",
    broken: "intent",
    invariants: "IntentBeforeSwap",
    failure: "IntentBeforeSwap",
  },
  {
    name: "native-broken-location",
    module: "NativeSelectorMove",
    kind: "policy",
    broken: "location",
    invariants: "RecordedLocationReachable",
    failure: "RecordedLocationReachable",
  },
  {
    name: "native-broken-receipt",
    module: "NativeSelectorMove",
    kind: "policy",
    broken: "receipt",
    invariants: "SuccessRequiresSettledReceiptGraph",
    failure: "SuccessRequiresSettledReceiptGraph",
  },
  {
    name: "native-copy-admission",
    module: "NativeCopyAdmission",
    broken: "none",
    constants: "Attempts = 3 Fixed = 13 Pool = 2",
    invariants:
      "LastAttemptRetained ExactPromotionEndpoint AdmissionRequiresSettlement FixedSuffixProtected",
    properties:
      "OptionalPoolNotRefilled AdmissionFollowsCurrentReadback CapacityRefusalPreservesDurableWork SourceMismatchDoesNotStage",
  },
  ...[
    ["optional-suffix", "FixedSuffixProtected"],
    ["matching-foreign", "ExactPromotionEndpoint"],
    ["early-admission", "AdmissionRequiresSettlement"],
  ].map(([broken, invariant]) => ({
    name: `native-copy-broken-${broken}`,
    module: "NativeCopyAdmission",
    broken,
    constants: "Attempts = 3 Fixed = 13 Pool = 2",
    invariants: invariant,
    failure: invariant,
  })),
  {
    name: "native-copy-broken-capacity-refusal",
    module: "NativeCopyAdmission",
    broken: "charge-refusal",
    constants: "Attempts = 3 Fixed = 13 Pool = 2",
    properties: "CapacityRefusalPreservesDurableWork",
    failure: "CapacityRefusalPreservesDurableWork",
    failureKind: "Action property",
  },
  {
    name: "native-copy-broken-unsealed-source-digest",
    module: "NativeCopyAdmission",
    broken: "ignore-source-digest",
    constants: "Attempts = 3 Fixed = 13 Pool = 2",
    properties: "SourceMismatchDoesNotStage",
    failure: "SourceMismatchDoesNotStage",
    failureKind: "Action property",
  },
  {
    name: "native-copy-broken-final-readback",
    module: "NativeCopyAdmission",
    broken: "skip-final-readback",
    constants: "Attempts = 3 Fixed = 13 Pool = 2",
    properties: "AdmissionFollowsCurrentReadback",
    failure: "AdmissionFollowsCurrentReadback",
    failureKind: "Action property",
  },
  {
    name: "native-copy-broken-refill",
    module: "NativeCopyAdmission",
    broken: "refill-pool",
    constants: "Attempts = 3 Fixed = 13 Pool = 2",
    properties: "OptionalPoolNotRefilled",
    failure: "OptionalPoolNotRefilled",
    failureKind: "Action property",
  },
  {
    name: "native-receipt-slots",
    module: "NativeReceiptSlot",
    broken: "none",
    constants: "Slots = 3",
    invariants:
      "UnclaimedIsRetained ObservationHasExactIdentity AdmissionHasSettledReceipt",
  },
  ...[
    ["reuse-unclaimed", "UnclaimedIsRetained"],
    ["match-foreign", "ObservationHasExactIdentity"],
    ["admit-early", "AdmissionHasSettledReceipt"],
  ].map(([broken, invariant]) => ({
    name: `native-receipt-broken-${broken}`,
    module: "NativeReceiptSlot",
    broken,
    constants: "Slots = 3",
    invariants: invariant,
    failure: invariant,
  })),
];
export const generatedContract9Cases = [
  { name: "generated-contract9-genesis", module: "GeneratedContract9Genesis" },
  {
    name: "generated-contract9-ignore-genesis",
    module: "GeneratedContract9Genesis",
    failure: "Contract9RequiresGenesis",
  },
  {
    name: "generated-contract9-wrong-head",
    module: "GeneratedContract9Genesis",
    failure: "SelectorMatchesBundle",
  },
  {
    name: "generated-contract9-ignore-native-evidence",
    module: "GeneratedContract9Genesis",
    failure: "Contract9RequiresOwnedEvidence",
  },
  {
    name: "generated-contract9-reconcile-before-qualification",
    module: "GeneratedContract9Genesis",
    failure: "QualificationBeforeEarlierSettlement",
  },
  {
    name: "generated-contract9-ignore-named-placements",
    module: "GeneratedContract9Genesis",
    failure: "LatestBundleRequiresOwnedPlacements",
  },
  {
    name: "generated-contract9-ignore-older-bundle-fence",
    module: "GeneratedContract9Genesis",
    failure: "OlderBundlesRespectNamedPlacements",
  },
];
export const externalCatalogCases = [
  { name: "external-catalog-preflight", module: "ExternalCatalogPreflight" },
  {
    name: "external-catalog-preflight-ignore-identity",
    module: "ExternalCatalogPreflight",
    failure: "OnlyPinnedCatalogObserved",
  },
  { name: "external-catalog-bootstrap", module: "ExternalCatalogBootstrap" },
  {
    name: "external-catalog-bootstrap-ignore-pin",
    module: "ExternalCatalogBootstrap",
    failure: "NoReplacementEffects",
  },
  {
    name: "external-catalog-source-admission",
    module: "ExternalCatalogSourceAdmission",
  },
  {
    name: "external-catalog-source-admission-ignore-prefix",
    module: "ExternalCatalogSourceAdmission",
    failure: "NoStalePrefixEffects",
  },
  {
    name: "external-catalog-source-admission-ignore-captured-scope",
    module: "ExternalCatalogSourceAdmission",
    failure: "NoUnpinnedPolicyEffects",
  },
  {
    name: "external-catalog-generated-genesis",
    module: "ExternalCatalogGeneratedGenesis",
  },
  {
    name: "external-catalog-generated-genesis-ignore-fence",
    module: "ExternalCatalogGeneratedGenesis",
    failure: "NoStaleGenesisEffects",
  },
  {
    name: "external-catalog-generated-genesis-ignore-target",
    module: "ExternalCatalogGeneratedGenesis",
    failure: "NoForeignGenesisEffects",
  },
  {
    name: "external-catalog-named-placement",
    module: "ExternalCatalogNamedPlacement",
  },
  {
    name: "external-catalog-named-placement-ignore-order",
    module: "ExternalCatalogNamedPlacement",
    failure: "NoOutOfOrderPlacementEffect",
  },
  {
    name: "external-catalog-named-placement-ignore-donor",
    module: "ExternalCatalogNamedPlacement",
    failure: "NoChangedDonorPlacementEffect",
  },
  {
    name: "external-catalog-named-placement-ignore-finder",
    module: "ExternalCatalogNamedPlacement",
    failure: "NoChangedFinderPromotion",
  },
];

export async function runPublicationModelCases({
  directory,
  evidence,
  java,
  javaArgs,
  tool,
  environment,
  command,
  cases,
  progressFile,
}) {
  const results = [];
  for (const spec of cases) {
    const model = join(evidence, spec.name);
    await mkdir(model, { mode: 0o700 });
    await copyFile(
      join(directory, `${spec.module}.tla`),
      join(model, `${spec.module}.tla`),
    );
    const config = join(model, "model.cfg");
    if (spec.broken === undefined)
      await copyFile(join(directory, `${spec.name}.cfg`), config);
    else
      await writeFile(
        config,
        `SPECIFICATION Spec\nCONSTANTS Broken = "${spec.broken}"\n${spec.kind ? `SelectorKind = "${spec.kind}"\n` : ""}${spec.constants ? `${spec.constants}\n` : ""}${spec.invariants ? `INVARIANTS ${spec.invariants}\n` : ""}${spec.properties ? `PROPERTY ${spec.properties}\n` : ""}CHECK_DEADLOCK FALSE\n`,
      );
    const run = command(
      java,
      [
        ...javaArgs,
        "-XX:+UseParallelGC",
        "-cp",
        tool.jar,
        "tlc2.TLC",
        "-workers",
        "1",
        "-config",
        "model.cfg",
        "-metadir",
        join(model, "states"),
        `${spec.module}.tla`,
      ],
      model,
      spec.name,
      environment,
    );
    await run.persist();
    if (spec.failure) {
      assert.notEqual(run.status, 0);
      assert.match(
        run.output,
        new RegExp(
          `${spec.failureKind ?? "Invariant"} ${spec.failure} is violated`,
        ),
        run.output,
      );
    } else {
      assert.equal(run.status, 0, run.output);
      assert.match(
        run.output,
        /Model checking completed\. No error has been found/,
        run.output,
      );
    }
    results.push({
      ...spec,
      outcome: spec.failure ? "required-counterexample" : "passed",
      evidence: model,
      stdout: run.stdout,
      shortestTrace: run.output.match(/State \d+: <[^>]+>/g) ?? [],
      counts: run.output.match(
        /\d+ states generated, \d+ distinct states found[^\n]*/,
      )?.[0],
    });
    await writeFile(
      join(evidence, progressFile),
      JSON.stringify(results, null, 2),
    );
  }
  return results;
}
