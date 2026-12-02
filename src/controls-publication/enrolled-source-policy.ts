import { isRecord } from "../conformance/value-shape.js";
import { digest, encodePublication, sha256 } from "./codec.js";
import { refuse } from "./failure.js";
import type {
  HostInstallInput,
  HostRegistrationInput,
} from "./generated/native-source-contract-1.js";
import { observeHostDeployment } from "./host-deployment-inputs.js";
import type {
  ExternalCatalogLock,
  PublicationNative,
  ValidatedAccountAnchor,
} from "./native-contract.js";
import {
  installNativeSourcePolicy,
  observePolicySlotBindings,
  openInstalledHostDeployment,
  readInstalledNamedPlacementSigner,
  registerHostDeployment,
} from "./native-source-policy.js";
import { type EnrolledPolicyOwner, enrolledPolicyOwner } from "./owner.js";
import {
  validateHostInstallInput,
  validateHostRegistrationInput,
} from "./schema.js";
import { ledgerName, nativeValue } from "./store.js";

function recipe(enrollment: Record<string, unknown>) {
  const input = enrollment.recipe;
  if (
    !isRecord(input) ||
    Object.keys(input).length !== 2 ||
    !validateHostRegistrationInput(input.registration) ||
    !isRecord(input.policy) ||
    Object.keys(input.policy).length !== 2
  )
    throw new Error("invalid-enrollment");
  const registration = input.registration;
  const proposed = {
    ...input.policy,
    deploymentRegistrationDigest: "0".repeat(64),
    expectedPriorGeneration: null,
  };
  if (
    !validateHostInstallInput(proposed) ||
    proposed.slots.length !== 1 ||
    proposed.requestId === registration.requestId ||
    registration.expectedPriorRegistration !== null ||
    registration.configurations.length !== 1
  )
    throw new Error("invalid-enrollment");
  return { registration, proposed };
}

function observedPolicyInput(
  binding: PublicationNative,
  anchor: ValidatedAccountAnchor,
  registration: HostRegistrationInput,
  proposed: HostInstallInput,
) {
  const observed = observeHostDeployment({
    native: binding,
    anchor,
    request: registration,
  });
  const slots = observePolicySlotBindings(binding, anchor, proposed.slots);
  const volume = anchor.host.anchor.volumeUuid;
  if (
    observed.configurations.some((file) => file.object.volumeUuid !== volume) ||
    slots.some(
      ({ enclosure, snapshot }) =>
        enclosure.object.volumeUuid !== volume ||
        snapshot.object.volumeUuid !== volume,
    )
  )
    refuse("unsafe-namespace", "Enrolled input belongs to another volume.");
  return {
    exclusions: observed.exclusions,
    registrationSeal: observed.inputBindingDigest,
    registrationDigest: sha256(encodePublication(observed.registration)),
    slotSeal: digest(slots),
  };
}

export async function planOrInstallEnrolledPolicy(input: {
  binding: PublicationNative;
  lease: ExternalCatalogLock;
  releaseDigest: string;
  role: "policy-plan" | "policy";
  enrollment: Record<string, unknown>;
  recheckBacking(): Promise<void>;
}) {
  const { binding, lease, releaseDigest, role, enrollment } = input;
  const { starterSha256, starterBytes } = enrollment;
  const { registration, proposed } = recipe(enrollment);
  if (
    !binding.observeExternalCatalogBootstrap ||
    typeof starterSha256 !== "string" ||
    typeof starterBytes !== "number" ||
    !Number.isSafeInteger(starterBytes) ||
    starterBytes < 1 ||
    starterBytes > 512 * 1024
  )
    throw new Error("invalid-enrollment");

  if (role === "policy-plan") {
    const { anchor } = binding.observeExternalCatalogBootstrap(lease);
    try {
      const name = nativeValue(binding.component(Buffer.from(ledgerName)));
      const ledger = nativeValue(
        binding.openRegularNoFollow(anchor.directory, name, "read"),
      );
      try {
        const first = nativeValue(
          binding.readLedger({
            kind: "slice",
            file: ledger,
            offset: 0,
            length: starterBytes,
          }),
        );
        if (
          first.totalLength !== starterBytes ||
          sha256(first.bytes) !== starterSha256
        )
          throw new Error("identity-changed");
        const { registrationSeal, registrationDigest, slotSeal } =
          observedPolicyInput(binding, anchor, registration, proposed);
        return {
          kind: "external-source-policy-planned",
          registrationSeal,
          registrationDigest,
          slotSeal,
          releaseSha256: releaseDigest,
        } as const;
      } finally {
        nativeValue(binding.close(ledger));
      }
    } finally {
      nativeValue(binding.close(anchor.directory));
    }
  }

  const { registrationSeal, registrationDigest, slotSeal } = enrollment;
  if (
    typeof registrationSeal !== "string" ||
    typeof registrationDigest !== "string" ||
    typeof slotSeal !== "string"
  )
    throw new Error("invalid-enrollment");
  const owner: EnrolledPolicyOwner = {
    binding,
    lease,
    releaseDigest,
    starterSha256,
    starterBytes,
    registrationRequestId: registration.requestId,
    policyRequestId: proposed.requestId,
    registrationSeal,
    registrationDigest,
    slotSeal,
    prepare(native, anchor) {
      const actual = observedPolicyInput(
        native,
        anchor,
        registration,
        proposed,
      );
      if (
        actual.registrationSeal !== registrationSeal ||
        actual.registrationDigest !== registrationDigest ||
        actual.slotSeal !== slotSeal
      )
        refuse(
          "root-replaced",
          "Enrolled host registration or source claim differs.",
        );
      return actual.exclusions;
    },
  };
  const registered = await registerHostDeployment(registration, owner);
  if (registered.kind !== "host-deployment-installed") return registered;
  if (registered.registrationDigest !== enrollment.registrationDigest)
    throw new Error("identity-changed");
  await input.recheckBacking();
  const authority = await openInstalledHostDeployment(owner);
  if (authority.kind !== "trusted-host-deployment") return authority;
  const installed = await installNativeSourcePolicy({
    deployment: authority.deployment,
    request: {
      ...proposed,
      deploymentRegistrationDigest: registered.registrationDigest,
    },
    enrolled: owner,
  });
  if (
    "kind" in installed &&
    (installed.kind === "refused" || installed.kind === "recovery-required")
  )
    return installed;
  const approvalKey = registration.namedPlacementApprovalSpkiHex;
  let approvalKeySha256: string | null = null;
  if (approvalKey) {
    const signer = await enrolledPolicyOwner(
      owner,
      "signer",
    )({
      mutate: false,
      context: { exclusionPaths: [] },
      run(store) {
        const { approvalKeySha256, registrationSha256 } =
          readInstalledNamedPlacementSigner(store, []);
        return { approvalKeySha256, registrationSha256 };
      },
    });
    if ("kind" in signer) return signer;
    if (
      signer.registrationSha256 !== registered.registrationDigest ||
      signer.approvalKeySha256 !== sha256(Buffer.from(approvalKey, "hex"))
    )
      throw new Error("identity-changed");
    approvalKeySha256 = signer.approvalKeySha256;
  }
  return {
    kind: "external-source-policy-installed",
    approvalKeySha256,
    registrationDigest: registered.registrationDigest,
    installation: installed,
    releaseSha256: releaseDigest,
  } as const;
}
