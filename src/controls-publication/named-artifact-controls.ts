import type {
  Artifact,
  Evidence,
  EvidenceReferences,
  NativeEntry,
  Source,
} from "../controls/generated/module-data-1.js";
import type { NamingArtifact } from "../naming/index.js";
import { digest } from "./codec.js";
import { refuse } from "./failure.js";
import type {
  ByteBinding,
  PhysicalClaim,
} from "./generated/publication-contract-1.js";

export type SettledArtifactPlacement = {
  candidateId: string;
  binding: {
    operationSha256: string;
    sourceReceiptSha256: string;
    sourceMemberOrdinal: number;
  };
  operation: {
    destinationPath: string;
    source: { byteLength: number; byteSha256: string };
  } & (
    | { kind: "copy-regular"; classification: NamingArtifact }
    | { kind: "copy-retained-regular" }
  );
  file: {
    path: readonly string[];
    claim: PhysicalClaim;
    body: ByteBinding;
    modifiedNs: string;
  };
};

export type NamedArtifactControls = {
  artifacts: Artifact[];
  sources: Source[];
  entries: Evidence[];
};

export function projectSettledNamedArtifacts(
  candidateId: string,
  placements: readonly SettledArtifactPlacement[],
): NamedArtifactControls {
  const artifacts: Artifact[] = [];
  const sources: Source[] = [];
  const entries: Evidence[] = [];
  const paths = new Set<string>();
  const artifactIds = new Set<string>();
  const sourceIds = new Set<string>();
  for (const placement of placements) {
    const { operation, file, binding } = placement;
    const { destinationPath } = operation;
    if (
      placement.candidateId !== candidateId ||
      digest(operation) !== binding.operationSha256 ||
      file.path.join("/") !== destinationPath ||
      file.claim.object.kind !== "regular" ||
      file.claim.location.rawNameBase64 !==
        Buffer.from(file.path.at(-1) ?? "").toString("base64") ||
      file.body.byteLength !== operation.source.byteLength ||
      file.body.byteSha256 !== operation.source.byteSha256 ||
      paths.has(destinationPath)
    )
      refuse(
        "evidence-mismatch",
        "Named placement does not bind a unique current file for this candidate.",
      );
    paths.add(destinationPath);

    const id = `evidence:named-placement:${binding.operationSha256}`;
    const evidence: EvidenceReferences = [{ kind: "evidence", id }];
    const known = <T>(value: T) => ({
      kind: "known" as const,
      value,
      evidence,
    });
    const unknown = (reason: string) => ({
      kind: "unknown" as const,
      reason,
      evidence: [],
    });
    const content =
      operation.kind === "copy-regular"
        ? artifactContent(operation.classification.traits.content)
        : undefined;
    entries.push({
      id,
      citation:
        operation.kind === "copy-retained-regular"
          ? "Current file verified at the path retained by its accepted plan."
          : content
            ? "Current file verified against its accepted named placement."
            : "Current file verified against its accepted named placement. Content classification remains unknown.",
      locator: { kind: "module-file", path: destinationPath },
      checked: unknown("The exact placement record has no observation date."),
      content: known(file.body.byteSha256),
    });
    if (operation.kind === "copy-retained-regular") continue;
    const { classification } = operation;
    if (
      sourceIds.has(classification.source.id) ||
      artifactIds.has(classification.id)
    )
      refuse(
        "evidence-mismatch",
        "Named placement classification identities must be unique.",
      );
    sourceIds.add(classification.source.id);
    artifactIds.add(classification.id);
    const legacy = classification.source.legacyIdentity;
    sources.push({
      id: classification.source.id,
      identity: legacy
        ? {
            kind: "legacy",
            algorithm: legacy.algorithm,
            originalId: legacy.value,
            evidence,
          }
        : {
            kind: "acquisition",
            acquisitionId: `${binding.sourceReceiptSha256}:${binding.sourceMemberOrdinal}`,
            algorithm: "native-source-member/1",
            evidence,
          },
      title: classification.source.title,
      locators: [{ kind: "module-file", value: destinationPath }],
      evidence,
    });
    if (!content) continue;

    const { annotation, grading } = classification.traits;
    const { metadata, object } = file.claim;
    const entry: NativeEntry = {
      pathBytesBase64: file.claim.location.rawNameBase64,
      kind: "file",
      data: known(file.body.byteSha256),
      mode: known(metadata.mode),
      flags: known(metadata.flags),
      mtimeNanoseconds: known(file.modifiedNs),
      birthtimeNanoseconds: known(object.birthtimeNs),
      acl:
        metadata.aclBytesBase64 === ""
          ? known([])
          : unknown("Native ACL bytes are retained in the placement claim."),
      xattrs: unknown(
        "Use the native placement record for extended attributes.",
      ),
      resourceFork: unknown(
        "Use the native placement record for fork custody.",
      ),
      symlinkTargetBytesBase64: null,
      specialType: null,
      hardlinkGroup: unknown("No hardlink group was inferred."),
    };
    artifacts.push({
      id: classification.id,
      path: destinationPath,
      source: { kind: "source", id: classification.source.id },
      representation: {
        kind: "file",
        fingerprintPolicy: "native-named-placement-observation/1",
        digest: known(digest(entry)),
        entries: [entry],
        bundleMembers: [],
        evidence,
      },
      traits: {
        content,
        annotation:
          annotation === "unknown"
            ? unknown("The accepted placement leaves annotation unknown.")
            : known(annotation),
        grading:
          grading === "unknown"
            ? unknown("The accepted placement leaves grading unknown.")
            : known(grading),
      },
      evidence,
    });
  }
  return { artifacts, sources, entries };
}

function artifactContent(
  classification: NamingArtifact["traits"]["content"],
): Artifact["traits"]["content"] | undefined {
  if (classification === "unknown") return undefined;
  if (classification === "questions-and-solutions")
    return ["questions", "solutions"];
  return [classification];
}
