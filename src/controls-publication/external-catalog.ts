import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isRecord } from "../conformance/value-shape.js";
import { moduleHeadPath } from "../controls/authority-paths.js";
import { systemPlistReader } from "../launchd/external-storage-policy.js";
import { digest } from "./codec.js";
import { refuse } from "./failure.js";
import { loadPublicationNative } from "./native/index.js";
import { enrolledVerificationOwner } from "./owner.js";
import { publicationRelease, runtimeDirectory } from "./release.js";
import { qualifyVerificationAcquisition } from "./verification-acquisition.js";
import {
  readBinding,
  sameBinding,
} from "../module-verification/evaluation-bytes.js";

function location(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || value.length === 0)
    throw new Error("invalid-enrollment");
  return value;
}

function mountedVolume(
  mount: string,
  uuid: string,
  kind: "image" | "physical",
): string {
  const value = systemPlistReader("diskutil", ["info", "-plist", mount]);
  if (
    value.MountPoint !== mount ||
    value.VolumeUUID !== uuid.toUpperCase() ||
    value.Internal !== false ||
    value.FilesystemType !== "apfs" ||
    typeof value.BusProtocol !== "string" ||
    (value.BusProtocol === "Disk Image") !== (kind === "image") ||
    typeof value.DeviceIdentifier !== "string" ||
    !/^disk[0-9]+s[0-9]+$/u.test(value.DeviceIdentifier)
  )
    throw new Error("unverified-mount");
  return value.DeviceIdentifier;
}

async function requireBackedImage(enrollment: Record<string, unknown>) {
  const mount = location(enrollment, "mount");
  const backing = location(enrollment, "backingMount");
  const image = location(enrollment, "image");
  if (
    !image.startsWith(`${backing}/`) ||
    (await realpath(mount)) !== mount ||
    (await realpath(backing)) !== backing ||
    (await realpath(image)) !== image
  )
    throw new Error("unverified-backing");
  const device = mountedVolume(mount, location(enrollment, "volume"), "image");
  const backingDevice = mountedVolume(
    backing,
    location(enrollment, "backingVolume"),
    "physical",
  );
  const images = systemPlistReader("hdiutil", ["info", "-plist"]).images;
  const attached = Array.isArray(images)
    ? images.filter((candidate: unknown) => {
        if (
          !isRecord(candidate) ||
          !Array.isArray(candidate["system-entities"])
        )
          return false;
        return candidate["system-entities"].some(
          (entry: unknown) =>
            isRecord(entry) &&
            entry["mount-point"] === mount &&
            entry["dev-entry"] === `/dev/${device}`,
        );
      })
    : [];
  const observed = attached[0];
  if (
    attached.length !== 1 ||
    !isRecord(observed) ||
    observed["image-path"] !== image
  )
    throw new Error("unverified-backing");
  const [file, enclosing, mounted] = await Promise.all([
    lstat(image, { bigint: true }),
    lstat(backing, { bigint: true }),
    lstat(mount, { bigint: true }),
  ]);
  if (
    backingDevice === device ||
    file.dev !== enclosing.dev ||
    file.dev === mounted.dev ||
    (!file.isDirectory() && !file.isFile()) ||
    file.ino.toString() !== enrollment.imageInode ||
    file.birthtimeNs.toString() !== enrollment.imageBirthNs
  )
    throw new Error("unverified-backing");
}

async function requireSqliteLibrary(enrollment: Record<string, unknown>) {
  const record = enrollment.sqlite;
  if (!isRecord(record)) throw new Error("invalid-enrollment");
  const library = location(record, "library");
  if (
    (await realpath(library)) !== library ||
    (await realpath(process.execPath)) !== record.executable
  )
    throw new Error("unsupported-host");
  const file = await open(
    library,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const observed = await file.stat();
    if (!observed.isFile() || observed.size > 8 * 1024 * 1024)
      throw new Error("unsupported-host");
    const bytes = Buffer.alloc(observed.size);
    const read = await file.read(bytes, 0, bytes.length, 0);
    const after = await file.stat();
    if (
      read.bytesRead !== bytes.length ||
      after.size !== observed.size ||
      after.mtimeMs !== observed.mtimeMs ||
      after.ctimeMs !== observed.ctimeMs
    )
      throw new Error("unsupported-host");
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== record.librarySha256) throw new Error("unsupported-host");
  } finally {
    await file.close();
  }
}

export type ExternalCatalogRole =
  | "empty"
  | "bootstrap-plan"
  | "bootstrap"
  | "policy-plan"
  | "policy"
  | "acquisition-plan"
  | "acquisition"
  | "genesis"
  | "named-placement"
  | "publication";

export async function runExternalVerification(
  action: "compile" | "run",
  path: string,
) {
  const releaseDigest = await publicationRelease();
  const native = loadPublicationNative();
  if (
    native.kind !== "ok" ||
    !("externalCatalogEnrollment" in native.value) ||
    typeof native.value.externalCatalogEnrollment !== "string"
  )
    return {
      report: { kind: "refused", code: "no-external-catalog-enrollment" },
      failed: true,
    };
  const binding = native.value;
  const enrollment: unknown = JSON.parse(
    binding.externalCatalogEnrollment as string,
  );
  if (
    !isRecord(enrollment) ||
    enrollment.version !== 1 ||
    enrollment.role !== "verification" ||
    enrollment.runtime !== runtimeDirectory ||
    !isRecord(enrollment.verification) ||
    !binding.acquireExternalCatalogLock ||
    !binding.releaseExternalCatalogLock
  )
    return {
      report: { kind: "refused", code: "invalid-enrollment" },
      failed: true,
    };
  const subject = enrollment.verification;
  const acquireLock = binding.acquireExternalCatalogLock;
  const releaseLock = binding.releaseExternalCatalogLock;
  const candidate = location(subject, "candidateId");
  const evidenceParent = location(subject, "evidenceParent");
  const receipt = readBinding(subject.receipt);
  const manifest = readBinding(subject.manifest);
  const runtimeRelease = readBinding(subject.runtimeRelease);
  const entry = pathToFileURL(
    join(
      runtimeDirectory,
      "native/verification/dist/src/module-verification/enrolled-entry.mjs",
    ),
  ).href;
  const { runEnrolledVerificationEntry } = (await import(
    entry
  )) as typeof import("../commands/module-verification-enrolled-entry.js");
  return runEnrolledVerificationEntry({
    action,
    path,
    runtimeRelease,
    qualify: async (request) => {
      if (
        request.owner !== "controls-publication" ||
        request.handle !== candidate ||
        !sameBinding(request.receipt, receipt) ||
        !sameBinding(request.manifest, manifest) ||
        request.files.get(moduleHeadPath)?.byteSha256 !== subject.headSha256
      )
        return {
          kind: "refused",
          code: "evidence-mismatch",
          evidence: [
            "Verification input differs from the fixed selected publication.",
          ],
        };
      await requireBackedImage(enrollment);
      await requireSqliteLibrary(enrollment);
      const lease = acquireLock();
      try {
        await requireBackedImage(enrollment);
        const owner = enrolledVerificationOwner({
          binding,
          lease,
          enrollment,
          releaseDigest,
          evidenceParent,
          validateScope(store) {
            const history = store.mixedRecords();
            const admitted = history.findKind(
              "generated-candidate-admitted",
              (row) => row.candidateId === candidate,
            );
            if (
              enrollment.nativeLedgerEvents !== history.length ||
              !admitted ||
              store.recordDigest(admitted) !==
                subject.destinationAdmissionSha256 ||
              digest(admitted.root) !== subject.destinationRootClaimSha256
            )
              refuse(
                "evidence-mismatch",
                "The held catalog or candidate claim differs.",
              );
          },
        });
        const result = await qualifyVerificationAcquisition(request, owner);
        await requireBackedImage(enrollment);
        return result;
      } finally {
        releaseLock(lease);
      }
    },
  });
}

export async function inspectExternalCatalog(
  role: ExternalCatalogRole,
  inspect = false,
  genesisAction: "plan" | "create" | "inspect" = "plan",
  namedPlacement?: {
    action: "prepare" | "apply" | "retry" | "inspect";
    groupIndex: number;
  },
  publicationAction: "publish" | "inspect" = "inspect",
) {
  try {
    const releaseSha256 = await publicationRelease();
    const native = loadPublicationNative();
    if (
      native.kind !== "ok" ||
      !("externalCatalogEnrollment" in native.value) ||
      typeof native.value.externalCatalogEnrollment !== "string"
    )
      return {
        kind: "refused",
        code: "no-external-catalog-enrollment",
      } as const;
    const enrollment: unknown = JSON.parse(
      native.value.externalCatalogEnrollment,
    );
    if (
      !isRecord(enrollment) ||
      enrollment.version !== 1 ||
      enrollment.runtime !== runtimeDirectory ||
      (enrollment.role ?? "empty") !== role
    )
      return { kind: "refused", code: "invalid-enrollment" } as const;
    await requireBackedImage(enrollment);
    if (role !== "empty") {
      const binding = native.value;
      if (
        !("acquireExternalCatalogLock" in binding) ||
        typeof binding.acquireExternalCatalogLock !== "function" ||
        !("releaseExternalCatalogLock" in binding) ||
        typeof binding.releaseExternalCatalogLock !== "function"
      )
        throw new Error("invalid-enrollment");
      await requireSqliteLibrary(enrollment);
      const lock = binding.acquireExternalCatalogLock();
      try {
        await requireBackedImage(enrollment);
        if (role === "publication") {
          const { runEnrolledPublicationRuntime } = await import(
            "./enrolled-publication-runtime.js"
          );
          const result = await runEnrolledPublicationRuntime({
            binding,
            lease: lock,
            enrollment,
            releaseDigest: releaseSha256,
            action: publicationAction,
          });
          await requireBackedImage(enrollment);
          return result;
        }
        if (role === "named-placement") {
          if (!namedPlacement) throw new Error("invalid-enrollment");
          const { runEnrolledNamedPlacement } = await import(
            "./enrolled-named-placement.js"
          );
          const result = await runEnrolledNamedPlacement({
            ...namedPlacement,
            binding,
            lease: lock,
            enrollment,
            releaseDigest: releaseSha256,
          });
          await requireBackedImage(enrollment);
          return result;
        }
        if (role === "genesis") {
          const { runEnrolledGeneratedCandidate } = await import(
            "./enrolled-generated-candidate.js"
          );
          const result = await runEnrolledGeneratedCandidate({
            binding,
            lease: lock,
            enrollment,
            releaseDigest: releaseSha256,
            action: genesisAction,
          });
          await requireBackedImage(enrollment);
          return result;
        }
        if (role === "acquisition-plan" || role === "acquisition") {
          const { planEnrolledNativeSource } = await import(
            "./enrolled-native-plan.js"
          );
          const result = await planEnrolledNativeSource({
            binding,
            lock,
            enrollment,
            releaseSha256,
            inspect,
          });
          await requireBackedImage(enrollment);
          return result;
        }
        if (role === "policy-plan" || role === "policy") {
          const { planOrInstallEnrolledPolicy } = await import(
            "./enrolled-source-policy.js"
          );
          const result = await planOrInstallEnrolledPolicy({
            binding,
            lease: lock,
            role,
            releaseDigest: releaseSha256,
            enrollment,
            recheckBacking: () => requireBackedImage(enrollment),
          });
          await requireBackedImage(enrollment);
          return result;
        }
        const { observeOrBootstrapCatalog } = await import(
          "./external-catalog-bootstrap.js"
        );
        const result = await observeOrBootstrapCatalog({
          binding,
          lease: lock,
          role,
          starterSha256: enrollment.starterSha256,
          runtimeDirectory,
          recheckBacking: () => requireBackedImage(enrollment),
        });
        await requireBackedImage(enrollment);
        return {
          kind:
            role === "bootstrap"
              ? "external-catalog-bootstrapped"
              : "external-catalog-bootstrap-planned",
          ...result,
          releaseSha256,
        } as const;
      } finally {
        binding.releaseExternalCatalogLock(lock);
      }
    } else {
      if (
        !("probeExternalCatalog" in native.value) ||
        typeof native.value.probeExternalCatalog !== "function" ||
        native.value.probeExternalCatalog() !== role
      )
        throw new Error("invalid-enrollment");
      await requireBackedImage(enrollment);
    }
    return {
      kind: "external-catalog-observed",
      catalog: role,
      releaseSha256,
    } as const;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    const code = [
      "invalid-enrollment",
      "unverified-mount",
      "unverified-backing",
      "missing",
      "unsafe-ancestry",
      "unsupported-host",
      "identity-changed",
      "busy",
      "external-lock-unavailable",
      "journal-recovery-required",
      "invalid-bootstrap-events",
    ].includes(reason)
      ? reason
      : "external-catalog-verification-failed";
    return { kind: "refused", code } as const;
  }
}
