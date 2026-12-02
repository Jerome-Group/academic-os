import type { ModuleDataGeneration } from "../controls/generated/control-generation-2.js";
import type { ModuleIdentity } from "../controls/generated/module-identity-1.js";
import type { SupportedModuleData as ModuleDataControl } from "../controls/generated/supported-controls.js";
import type { CanonicalModuleHead } from "../controls/module-head.js";
import {
  moduleHeadPath,
  readControls,
  safeRelativePath,
} from "../controls/read-controls.js";
import {
  contract9HeadSchemaId,
  headSchemaId,
  identitySchemaId,
  moduleDataGenerationSchemaId,
  validateIdentity,
  validateSupportedModuleData,
} from "../controls/schema-registry.js";
import { digest, encodePublication, freezeBytes, thawBytes } from "./codec.js";
import { refuse } from "./failure.js";
import type {
  ExpectedHead,
  FrozenBytes,
  ModuleAggregate,
  PlannedFile,
  PublicationBundle,
} from "./generated/publication-contract-1.js";
import { requireFileBytes, requireInputBytes } from "./limits.js";
import type { NamedArtifactControls } from "./named-artifact-controls.js";
import { parseBytes, validateBundle } from "./schema.js";

export type QualifiedPublicationInputs = {
  retainedEvidence?: FrozenBytes;
  namedArtifacts?: NamedArtifactControls & { settlementCount: number };
};

export function moduleAggregate(identity: ModuleIdentity): ModuleAggregate {
  return {
    kind: "module",
    module: identity.module,
    moduleCode: identity.moduleCode,
  };
}

export function decodeIdentity(bytes: Uint8Array): ModuleIdentity {
  return parseBytes(bytes, validateIdentity);
}

export function decodeBundle(
  bytes: Uint8Array,
  aggregate: ModuleAggregate,
): PublicationBundle {
  requireInputBytes(bytes);
  const bundle = parseBytes(bytes, validateBundle);
  const roles = new Set<string>();
  const paths = new Set<string>(["generation.json"]);
  const values: ModuleDataControl[] = [];
  for (const control of bundle.controls) {
    if (
      !safeRelativePath(control.file) ||
      roles.has(control.role) ||
      paths.has(control.file)
    )
      throw new Error(
        "Duplicate control role or unsafe/conflicting control path.",
      );
    roles.add(control.role);
    paths.add(control.file);
    requireFileBytes(control.bytes.byteLength);
    const raw = thawBytes(control.bytes);
    const value =
      control.role === "module-identity"
        ? decodeIdentity(raw)
        : decodeData(raw);
    if (
      value.module !== aggregate.module ||
      value.moduleCode !== aggregate.moduleCode
    )
      throw new Error("Control identity differs from the admitted aggregate.");
    if ("role" in value) {
      if (value.role !== control.role)
        throw new Error("Control role differs from its binding.");
      values.push(value);
    }
  }
  for (const path of paths)
    if (
      [...paths].some((other) => other !== path && other.startsWith(`${path}/`))
    )
      throw new Error("Control paths conflict as a file and directory.");
  const artifacts = values.find((value) => value.role === "artifacts");
  if (
    artifacts?.role !== "artifacts" ||
    artifacts.artifacts.length ||
    artifacts.sources.length
  )
    throw new Error(
      "Native artifacts and sources have no admitted byte source.",
    );
  const dependencies = new Map<
    string,
    PublicationBundle["dependencies"][number]
  >();
  const nativeEvidence =
    "nativeRetainedEvidence" in bundle
      ? bundle.nativeRetainedEvidence
      : undefined;
  const nativePath = nativeEvidence
    ? `.academic-os/retained-inputs/${nativeEvidence.bytes.byteSha256}`
    : undefined;
  if (nativeEvidence) requireFileBytes(nativeEvidence.bytes.byteLength);
  for (const dependency of bundle.dependencies) {
    requireFileBytes(dependency.bytes.byteLength);
    const raw = thawBytes(dependency.bytes);
    if (
      dependency.path !==
      `.academic-os/retained-inputs/${dependency.bytes.byteSha256}`
    )
      throw new Error(
        "Dependency must use its immutable module-relative hash path.",
      );
    const prior = dependencies.get(dependency.path);
    if (prior && digest(prior.bytes) !== digest(dependency.bytes))
      throw new Error("Conflicting dependency bytes.");
    dependencies.set(dependency.path, dependency);
    if (raw.byteLength !== dependency.bytes.byteLength)
      throw new Error("Dependency length mismatch.");
    if (
      dependency.path === nativePath ||
      (dependency.kind === "retained-original" &&
        dependency.evidenceId === nativeEvidence?.evidenceId)
    )
      throw new Error("Native retained evidence has a supplied dependency.");
  }
  const used = new Set<PublicationBundle["dependencies"][number]>();
  let foundNativeEvidence = false;
  for (const control of values) {
    if (control.role === "evidence")
      for (const entry of control.entries) {
        if (nativeEvidence && entry.id === nativeEvidence.evidenceId) {
          if (
            foundNativeEvidence ||
            entry.locator.kind !== "retained-original" ||
            entry.locator.path !== nativePath ||
            entry.locator.byteLength !== nativeEvidence.bytes.byteLength ||
            entry.locator.byteSha256 !== nativeEvidence.bytes.byteSha256 ||
            (entry.content.kind === "known" &&
              entry.content.value !== nativeEvidence.bytes.byteSha256)
          )
            throw new Error(
              "Native retained evidence differs from its locator.",
            );
          foundNativeEvidence = true;
          continue;
        }
        if (entry.locator.kind === "module-file")
          throw new Error("Module-file evidence is not admitted.");
        if (entry.locator.kind !== "retained-original") {
          if (entry.content.kind === "known")
            throw new Error(
              "Known evidence hash requires retained byte evidence.",
            );
          continue;
        }
        const locator = entry.locator;
        const dependency = bundle.dependencies.find(
          (item) =>
            item.kind === "retained-original" &&
            item.evidenceId === entry.id &&
            item.path === locator.path,
        );
        if (
          !dependency ||
          dependency.bytes.byteLength !== entry.locator.byteLength ||
          dependency.bytes.byteSha256 !== entry.locator.byteSha256
        )
          throw new Error(
            "Retained-original evidence bytes are missing or differ.",
          );
        if (
          entry.content.kind === "known" &&
          entry.content.value !== dependency.bytes.byteSha256
        )
          throw new Error("Evidence content hash differs from retained bytes.");
        used.add(dependency);
      }
    if (control.role === "preferences") {
      const shared = control.sharedBundle;
      const dependency = bundle.dependencies.find(
        (item) =>
          item.kind === "shared-preferences" &&
          item.id === shared.id &&
          item.version === shared.version &&
          item.bytes.byteSha256 === shared.byteSha256,
      );
      if (!dependency) throw new Error("Shared preferences bytes are missing.");
      used.add(dependency);
    }
  }
  if (used.size !== bundle.dependencies.length)
    throw new Error("Unreferenced or duplicate dependency binding.");
  if (nativeEvidence && !foundNativeEvidence)
    throw new Error(
      "Native retained evidence has no canonical Evidence entry.",
    );
  return bundle;
}

export function requireGeneratedBundleExpectedHead(
  bundle: PublicationBundle,
  expected: ExpectedHead,
): void {
  if (bundle.schemaVersion !== 1 && expected.kind !== "absent")
    refuse(
      "unsupported-effect",
      "Initial Contract 9 publication requires an absent expected head.",
    );
}

export function generationFiles(
  bundle: PublicationBundle,
  aggregate: ModuleAggregate,
  generationId: string,
  qualified?: QualifiedPublicationInputs,
): PlannedFile[] {
  const controls = qualifiedControlBytes(bundle, qualified?.namedArtifacts);
  const root = `.academic-os/control-generations/${generationId}`;
  const generation: ModuleDataGeneration = {
    $schema: moduleDataGenerationSchemaId,
    schemaVersion: 2,
    module: aggregate.module,
    moduleCode: aggregate.moduleCode,
    generationId,
    controls: controls.map((control) => ({
      file: control.file,
      role: control.role,
      schema:
        control.role === "module-identity"
          ? identitySchemaId
          : decodeData(thawBytes(control.bytes)).$schema,
      byteSha256: control.bytes.byteSha256,
    })),
    coverage: "module-data",
  };
  const generationBytes = freezeBytes(encodePublication(generation));
  const selection = {
    module: aggregate.module,
    moduleCode: aggregate.moduleCode,
    generation: {
      file: `${root}/generation.json`,
      schema: moduleDataGenerationSchemaId,
      byteSha256: generationBytes.byteSha256,
      id: generationId,
    },
  } as const;
  const head: CanonicalModuleHead =
    bundle.schemaVersion !== 1
      ? {
          ...selection,
          $schema: contract9HeadSchemaId,
          schemaVersion: 2,
          contractVersion: 9,
        }
      : {
          ...selection,
          $schema: headSchemaId,
          schemaVersion: 1,
          contractVersion: 8,
        };
  const files: PlannedFile[] = [
    ...controls.map(
      (control): PlannedFile => ({
        path: `${root}/${control.file}`,
        kind: "control",
        bytes: control.bytes,
      }),
    ),
    {
      path: `${root}/generation.json`,
      kind: "generation",
      bytes: generationBytes,
    },
    {
      path: moduleHeadPath,
      kind: "head",
      bytes: freezeBytes(encodePublication(head)),
    },
    ...[
      ...new Map(bundle.dependencies.map((item) => [item.path, item])).values(),
    ].map(
      (item): PlannedFile => ({
        path: item.path,
        kind: "retained-input",
        bytes: item.bytes,
      }),
    ),
  ];
  const nativeEvidence =
    "nativeRetainedEvidence" in bundle
      ? bundle.nativeRetainedEvidence
      : undefined;
  if (nativeEvidence) {
    const expected = nativeEvidence.bytes;
    const ownedEvidence = qualified?.retainedEvidence;
    if (
      !ownedEvidence ||
      ownedEvidence.byteLength !== expected.byteLength ||
      ownedEvidence.byteSha256 !== expected.byteSha256
    )
      refuse(
        "evidence-mismatch",
        "Native retained evidence requires exact owner-qualified bytes.",
      );
    files.push({
      kind: "retained-input",
      path: `.academic-os/retained-inputs/${expected.byteSha256}`,
      bytes: ownedEvidence,
    });
  }
  for (const file of files) requireFileBytes(file.bytes.byteLength);
  validateCompleteFiles(files, aggregate);
  return files;
}

export function qualifiedControlBytes(
  bundle: PublicationBundle,
  named: QualifiedPublicationInputs["namedArtifacts"],
): PublicationBundle["controls"] {
  if (bundle.schemaVersion !== 4) return bundle.controls;
  if (!named || named.settlementCount !== bundle.namedArtifactPlacements.length)
    refuse(
      "evidence-mismatch",
      "Named artifacts require exact current placement claims from the publication owner.",
    );
  return bundle.controls.map((control) => {
    if (control.role !== "artifacts" && control.role !== "evidence")
      return control;
    const data = decodeData(thawBytes(control.bytes));
    const projected =
      data.role === "artifacts"
        ? { ...data, artifacts: named.artifacts, sources: named.sources }
        : data.role === "evidence"
          ? { ...data, entries: [...data.entries, ...named.entries] }
          : data;
    return { ...control, bytes: freezeBytes(encodePublication(projected)) };
  });
}

function decodeData(bytes: Uint8Array): ModuleDataControl {
  return parseBytes(bytes, validateSupportedModuleData);
}

export function validateCompleteFiles(
  files: PlannedFile[],
  aggregate: ModuleAggregate,
): void {
  const result = readControls({
    moduleCode: aggregate.moduleCode,
    files: files.map((file) => ({
      kind: "file",
      path: file.path,
      bytes: thawBytes(file.bytes),
    })),
  });
  if (
    result.kind !== "canonical" ||
    result.coverage !== "validated-module-data"
  )
    throw new Error(
      `Complete module graph refused: ${result.diagnostics.map((item) => item.message).join(" ")}`,
    );
}
