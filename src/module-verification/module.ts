import {
  moduleHeadPath,
  recordSelectorPath,
} from "../controls/authority-paths.js";
import {
  encodeCanonicalJson,
  freezeBytes,
  sha256,
} from "../controls/canonical-json.js";
import type {
  Artifact,
  Decision,
  Evidence,
} from "../controls/generated/module-data-1.js";
import type { VerificationControlV2 } from "../controls/generated/module-data-2.js";
import type {
  AcceptedDecision,
  Fragment,
  LogicalFile,
  Observation,
  SnapshotPacket,
} from "../controls/generated/module-verification-1.js";
import { readModuleHead } from "../controls/module-head.js";
import { readControls } from "../controls/read-controls.js";
import type { CanonicalControl } from "../controls/types.js";
import {
  type Binding,
  binding,
  bytes,
  immutable,
  malformed,
  parseVerification,
  requireBinding,
  safePath,
  sameBinding,
  VerificationFailure,
  valueBinding,
} from "./packets.js";
import {
  type AcceptedSyntheticFixtureOwner,
  orderedSnapshot,
} from "./synthetic-fixtures.js";

export class VerificationModule {
  private constructor(
    readonly packet: SnapshotPacket,
    readonly selected: Extract<
      ReturnType<typeof readControls>,
      { kind: "canonical" }
    >,
    readonly verification: VerificationControlV2,
  ) {
    immutable(packet);
    immutable(selected);
    immutable(verification);
  }
  static fromParsedPacket(input: {
    packet: SnapshotPacket;
    fixtures: AcceptedSyntheticFixtureOwner;
  }): VerificationModule {
    return VerificationModule.fromPacket(input.packet, (packet) =>
      input.fixtures.authorize(packet),
    );
  }
  static fromQualifiedAcquisition(input: {
    packet: SnapshotPacket;
    qualifiedSnapshot: Binding;
  }): VerificationModule {
    return VerificationModule.fromPacket(input.packet, (packet) => {
      if (packet.admission.kind !== "acquisition-handle/1")
        malformed("Expected the qualified Module acquisition snapshot.");
      requireBinding(
        "acquired-snapshot",
        input.qualifiedSnapshot,
        valueBinding(packet),
      );
    });
  }
  private static fromPacket(
    snapshot: SnapshotPacket,
    authorize: (packet: SnapshotPacket) => void,
  ): VerificationModule {
    const packet = orderedSnapshot(
      parseVerification<SnapshotPacket>(snapshot, "SnapshotPacket"),
    );
    const allFiles = [
      ...packet.selectedFiles,
      ...packet.observations.map(({ file }) => file),
      ...packet.procedurePreferences,
    ];
    if (allFiles.some(({ path }) => path === recordSelectorPath))
      malformed(
        "The selected Module Records authority is outside this compiler route.",
      );
    authorize(packet);
    const headFile = packet.selectedFiles.find(
      (file) => file.path === moduleHeadPath,
    );
    if (!headFile) malformed("Missing selected canonical head.");
    const head = readModuleHead({
      kind: "file",
      path: headFile.path,
      bytes: bytes(headFile.content),
    });
    if (head.kind !== "read")
      malformed(
        `Invalid selected canonical head. ${head.diagnostics.map((item) => item.message).join(" ")}`,
      );
    if (packet.selectedFiles.length !== 20)
      malformed(
        "Selected generation must contain exactly head, generation and eighteen controls.",
      );
    const selected = readControls({
      moduleCode: head.value.moduleCode,
      files: allFiles
        .filter(
          (file, index, all) =>
            all.findIndex((other) => other.path === file.path) === index,
        )
        .map((file) => ({
          kind: "file",
          path: file.path,
          bytes: bytes(file.content),
        })),
    });
    if (
      selected.kind !== "canonical" ||
      selected.coverage !== "validated-module-data" ||
      selected.diagnostics.length
    )
      throw new VerificationFailure({
        kind: "owner-refused",
        evidence: {
          kind: "owner-evidence",
          owner: "controls",
          subject: valueBinding(packet.selectedFiles),
          diagnostics: freezeBytes(encodeCanonicalJson(selected.diagnostics)),
        },
      });
    const control = selected.controls.find(
      (value) => value.role === "verification",
    )?.value;
    if (
      !control ||
      !("role" in control) ||
      control.role !== "verification" ||
      control.schemaVersion !== 2
    )
      malformed("An explicit version 2 verification control is required.");
    const module = new VerificationModule(
      structuredClone(packet),
      selected,
      control,
    );
    module.validateClosure();
    return module;
  }
  control<R extends Exclude<CanonicalControl["role"], "module-identity">>(
    role: R,
  ) {
    const value = this.selected.controls.find(
      (value) => value.role === role,
    )?.value;
    if (!value || !("role" in value) || value.role !== role)
      malformed(`Missing ${role} control.`);
    return value;
  }
  artifact(id: string): Artifact | undefined {
    const control = this.control("artifacts");
    return control.role === "artifacts"
      ? control.artifacts.find((value) => value.id === id)
      : undefined;
  }
  evidence(id: string): Evidence | undefined {
    const control = this.control("evidence");
    return control.role === "evidence"
      ? control.entries.find((value) => value.id === id)
      : undefined;
  }
  decision(id: string): Decision | undefined {
    const control = this.control("decisions");
    return control.role === "decisions"
      ? control.entries.find((value) => value.id === id)
      : undefined;
  }
  observation(id: string): Observation | undefined {
    return this.packet.observations.find((value) => value.reference.id === id);
  }
  acceptedDecision(id: string): AcceptedDecision | undefined {
    return this.packet.acceptedDecisions.find(
      (value) => value.reference.id === id,
    );
  }
  get inputBinding(): Binding {
    return valueBinding(this.packet);
  }
  get preferencesBinding(): Binding {
    return valueBinding(this.packet.procedurePreferences);
  }
  fragment(fragment: Fragment): void {
    const source = this.observation(fragment.source.id);
    if (source?.reference.kind !== "evidence")
      malformed(`Missing exact fragment observation ${fragment.source.id}.`);
    const content = source.file.content;
    const original =
      source.origin.kind === "direct"
        ? source.origin.binding
        : source.origin.original;
    requireBinding("fragment-original", fragment.original, original);
    requireBinding("fragment-extraction", fragment.extraction, content);
    if (source.origin.kind === "direct") {
      if (
        fragment.extractor.recipe !== "utf8-identity/1" ||
        fragment.location.kind !== "utf8-bytes"
      )
        malformed("Direct source requires UTF-8 identity byte coordinates.");
      requireBinding("identity-extraction", original, content);
    } else if (
      fragment.extractor.name !== source.origin.extractor ||
      fragment.extractor.version !== source.origin.version ||
      fragment.extractor.recipe !== source.origin.recipe
    )
      malformed(
        "Fragment extractor differs from retained extraction provenance.",
      );
    if (fragment.location.start > content.byteLength - fragment.location.length)
      malformed("Fragment range exceeds exact extraction.");
    const extracted = bytes(content);
    const segment = extracted.subarray(
      fragment.location.start,
      fragment.location.start + fragment.location.length,
    );
    if (sha256(segment) !== fragment.fragmentSha256)
      malformed("Exact fragment hash differs.");
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(segment);
    } catch {
      malformed("Fragment splits a UTF-8 code point.");
    }
  }
  private validateClosure(): void {
    const paths = new Map<string, Binding>();
    const groups: { files: LogicalFile[]; uniquePaths: boolean }[] = [
      { files: this.packet.selectedFiles, uniquePaths: true },
      { files: this.packet.procedurePreferences, uniquePaths: true },
      {
        files: this.packet.observations.map(({ file }) => file),
        uniquePaths: false,
      },
      {
        files: this.packet.acceptedDecisions.map(({ judgment }) => judgment),
        uniquePaths: true,
      },
    ];
    for (const { files, uniquePaths } of groups) {
      const seen = new Set<string>();
      for (const file of files) {
        if (!safePath(file.path) || (uniquePaths && seen.has(file.path)))
          malformed(`Unsafe or duplicate logical path ${file.path}.`);
        seen.add(file.path);
        const previous = paths.get(file.path);
        if (previous) requireBinding(file.path, previous, file.content);
        paths.set(file.path, binding(bytes(file.content)));
      }
    }
    const references = new Set<string>();
    for (const observation of this.packet.observations) {
      if (references.has(observation.reference.id))
        malformed("Conflicting observation reference.");
      references.add(observation.reference.id);
      if (observation.origin.kind === "direct")
        requireBinding(
          "observation-origin",
          observation.origin.binding,
          observation.file.content,
        );
      else {
        bytes(observation.origin.transcript.content);
        if (
          !this.packet.observations.some((value) =>
            sameBinding(
              value.file.content,
              observation.origin.kind === "extracted"
                ? observation.origin.original
                : observation.origin.binding,
            ),
          )
        )
          malformed("Extraction lacks retained original bytes.");
      }
      if (observation.reference.kind === "artifact") {
        const artifact = this.artifact(observation.reference.id);
        if (!artifact)
          malformed("Observation references an absent canonical artifact.");
        if (
          artifact.path !== observation.file.path ||
          artifact.representation.kind !== "file"
        )
          malformed("Observed artifact path or native representation differs.");
        const data = artifact.representation.entries[0].data;
        if (
          data.kind !== "known" ||
          data.value !== observation.file.content.byteSha256
        )
          malformed("Canonical artifact does not bind its observed bytes.");
      } else if (observation.reference.kind === "evidence") {
        const evidence = this.evidence(observation.reference.id);
        if (!evidence)
          malformed("Observation references absent canonical evidence.");
        if (evidence.content.kind !== "known")
          malformed("Observed source needs an explicit canonical hash.");
        const original =
          observation.origin.kind === "direct"
            ? observation.file.content
            : observation.origin.original;
        if (evidence.content.value !== original.byteSha256)
          malformed("Canonical evidence hash differs from original bytes.");
        if (evidence.locator.kind === "retained-original")
          requireBinding("retained-original", evidence.locator, original);
      } else if (!this.decision(observation.reference.id))
        malformed("Observation references absent canonical decision.");
    }
    if (
      new Set(this.packet.acceptedDecisions.map((value) => value.reference.id))
        .size !== this.packet.acceptedDecisions.length
    )
      malformed("Duplicate accepted decision.");
    for (const accepted of this.packet.acceptedDecisions) {
      const canonical = this.decision(accepted.reference.id);
      if (
        canonical?.status !== "accepted" ||
        canonical.scope.subjects.some(
          (subject) =>
            subject.startsWith("module:") &&
            subject !== this.selected.shape.head.module,
        )
      )
        malformed(
          "Accepted decision lacks matching canonical accepted identity and Module scope.",
        );
      if (accepted.subject.kind === "rubric-applicability") {
        if (
          accepted.subject.module !== this.selected.shape.head.module ||
          !canonical.scope.subjects.includes(accepted.subject.component)
        )
          malformed(
            "Rubric applicability decision has wrong Module or component scope.",
          );
        this.fragment(accepted.subject.fragment);
      }
    }
    const preference = this.control("preferences");
    if (
      preference.role === "preferences" &&
      !this.packet.procedurePreferences.some(
        (file) =>
          file.content.byteSha256 === preference.sharedBundle.byteSha256,
      )
    )
      malformed("Exact shared preference bytes are missing.");
    for (const reference of this.verification.adaptationDecisions) {
      const decision = this.acceptedDecision(reference.id);
      if (
        decision?.subject.kind !== "verification-adaptation" ||
        decision.subject.checks.some(
          (id) => !this.verification.checks.some((check) => check.id === id),
        )
      )
        malformed(
          "Verification adaptation lacks its exact accepted check subject.",
        );
      for (const expected of decision.subject.inputs)
        if (
          ![...paths.values()].some((observed) =>
            sameBinding(expected, observed),
          )
        )
          malformed(
            "Verification adaptation input is outside the observed closure.",
          );
    }
  }
}
