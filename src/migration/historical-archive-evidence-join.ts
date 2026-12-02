import { isRecord } from "../conformance/value-shape.js";
import {
  canonicalBase64,
  digest,
  encodeCanonicalJson,
  freezeBytes,
  sha256,
} from "../controls/canonical-json.js";
import { validateModuleData } from "../controls/schema-registry.js";
import { readStrictJson } from "../controls/strict-json.js";
import type { PublicationBundle } from "../controls-publication/index.js";
import { historicalProjectionRefusal } from "./detached-historical-archive.js";
import { projectHistoricalControllers } from "./historical-controller-projection.js";
import { projectHistoricalPreferences } from "./historical-preferences-projection.js";

export function projectHistoricalArchiveEvidence(input: {
  packetBytes: Uint8Array;
  releaseSha256: string;
  expectedAcceptanceSha256: string;
  governingPinSha256: string;
}) {
  const refuse = historicalProjectionRefusal;
  const read = readStrictJson(
    input.packetBytes,
    "historical archive join packet",
  );
  if (read.kind !== "read" || !isRecord(read.value))
    return refuse("invalid-input");
  const { controllers, pinBase64, ...archiveFields } = read.value;
  if (!isRecord(controllers) || typeof pinBase64 !== "string")
    return refuse("invalid-input");

  const controller = projectHistoricalControllers({
    ...input,
    packetBytes: encodeCanonicalJson({ ...archiveFields, controllers }),
  });
  if (controller.outcome !== "projected") return controller;
  const preferences = projectHistoricalPreferences({
    ...input,
    packetBytes: encodeCanonicalJson({ ...archiveFields, pinBase64 }),
  });
  if (preferences.outcome !== "projected") return preferences;
  if (
    controller.identitySha256 !== preferences.identitySha256 ||
    digest(controller.identity) !== digest(preferences.identity) ||
    digest(controller.archive) !== digest(preferences.archive) ||
    controller.projectionReleaseSha256 !== preferences.projectionReleaseSha256
  )
    return refuse("archive-projection-lineage-mismatch");

  const [definition, profile, curation, controllerEvidence] =
    controller.controls;
  const [sharedPreferences, preferencesEvidence] = preferences.controls;
  const entries = [
    ...controllerEvidence.entries,
    ...preferencesEvidence.entries,
  ];
  if (new Set(entries.map(({ id }) => id)).size !== entries.length)
    return refuse("conflicting-archived-evidence-id");
  const evidence = { ...controllerEvidence, entries };
  if (!validateModuleData(evidence)) return refuse("invalid-joined-evidence");

  const contents = new Map<string, ReturnType<typeof freezeBytes>>();
  for (const value of Object.values(controllers)) {
    if (typeof value !== "string" || !canonicalBase64(value))
      return refuse("invalid-input");
    const bytes = freezeBytes(Buffer.from(value, "base64"));
    contents.set(bytes.byteSha256, bytes);
  }
  const controllerDependencies: PublicationBundle["dependencies"] = [];
  for (const { id, locator } of controllerEvidence.entries) {
    if (locator.kind !== "retained-original")
      return refuse("joined-evidence-custody-mismatch");
    const bytes = contents.get(locator.byteSha256);
    const path = `.academic-os/retained-inputs/${locator.byteSha256}`;
    if (
      !bytes ||
      bytes.byteLength !== locator.byteLength ||
      path !== locator.path
    )
      return refuse("joined-evidence-custody-mismatch");
    controllerDependencies.push({
      kind: "retained-original",
      evidenceId: id,
      path,
      bytes,
    });
  }

  const proposal = {
    schemaVersion: 1,
    outcome: "projected",
    authority: "unadmitted",
    effects: [],
    scope: "historical-controllers-and-shared-preferences",
    projectionReleaseSha256: input.releaseSha256,
    packetSha256: sha256(input.packetBytes),
    archive: controller.archive,
    identity: controller.identity,
    identitySha256: controller.identitySha256,
    projections: {
      controllers: {
        packetSha256: controller.packetSha256,
        proposalSha256: controller.proposalSha256,
      },
      preferences: {
        packetSha256: preferences.packetSha256,
        proposalSha256: preferences.proposalSha256,
      },
    },
    governingPin: preferences.governingPin,
    localPreferences: preferences.localPreferences,
    controls: [definition, profile, curation, evidence, sharedPreferences],
    dependencies: [...controllerDependencies, ...preferences.dependencies],
    unresolved: {
      definitionCitations: controller.unresolved.definitionCitations,
      definitionCitationLinks: controller.unresolved.definitionCitationLinks,
      profile: controller.unresolved.profile,
      curationEvents: controller.unresolved.curationEvents,
    },
  } as const;
  return { ...proposal, proposalSha256: digest(proposal) };
}
