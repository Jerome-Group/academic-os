import { createHash, type Hash } from "node:crypto";
import { digest, encodePublication, equalBytes } from "./codec.js";
import type {
  EndFrame,
  ManifestEntry,
  MetadataValue,
  PlannedEvidence,
  Refused,
} from "./generated/native-source-contract-1.js";
import type {
  NativeResult,
  PublicationNative,
  ScanCursor,
} from "./native-contract.js";
import {
  parseBytes,
  validateEndFrame,
  validateManifestEntry,
} from "./schema.js";
import { ReplayAllocation, unsharedAllocation } from "./replay-allocation.js";
import { sourceRowDigest } from "./native-source-scope.js";

export const nativeWindow = 1048576;
export const maximumEvidenceBytes = 2147483648;
const magic = Buffer.from("AONR0001");
export class NativeSourceFailure extends Error {
  constructor(readonly result: Refused) {
    super(result.evidence.join(" "));
  }
}
export function refuseNative(code: Refused["code"], evidence: string): never {
  throw new NativeSourceFailure({
    kind: "refused",
    code,
    evidence: [
      Array.from(evidence || "Native acquisition refused.")
        .slice(0, 512)
        .join(""),
    ],
  });
}
export function fact(value: unknown, message: string): asserts value {
  if (!value) refuseNative("unsupported-representation", message);
}
export function sourceValue<T>(value: NativeResult<T>): T {
  if (value.kind === "ok") return value.value;
  refuseNative(
    value.code === "capacity-exhausted"
      ? "capacity-exhausted"
      : value.code === "source-changed" || value.code === "identity-changed"
        ? "source-changed"
        : value.code === "unsupported-representation"
          ? "unsupported-representation"
          : "source-not-eligible",
    `${value.operation}: ${value.code}`,
  );
}
export function decimal(
  value: string,
  maximum = BigInt(Number.MAX_SAFE_INTEGER),
): bigint {
  fact(/^(0|[1-9][0-9]*)$/u.test(value), "Noncanonical unsigned decimal.");
  const n = BigInt(value);
  fact(
    n <= maximum,
    "Unsigned conversion exceeds its native or release bound.",
  );
  return n;
}
export function signedTime(value: string): {
  seconds: bigint;
  nanoseconds: bigint;
} {
  fact(
    /^(0|-?[1-9][0-9]*)$/u.test(value),
    "Noncanonical signed total nanoseconds.",
  );
  const n = BigInt(value),
    billion = 1000000000n;
  fact(
    n >= -(1n << 63n) * billion &&
      n <= ((1n << 63n) - 1n) * billion + billion - 1n,
    "Signed date exceeds signed 64-bit seconds.",
  );
  const remainder = ((n % billion) + billion) % billion;
  return { seconds: (n - remainder) / billion, nanoseconds: remainder };
}
export function rawName(value: string): Buffer {
  const bytes = Buffer.from(value, "base64");
  fact(
    bytes.toString("base64") === value &&
      bytes.length > 0 &&
      bytes.length <= 255 &&
      !bytes.includes(0) &&
      !bytes.includes(47) &&
      !bytes.equals(Buffer.from(".")) &&
      !bytes.equals(Buffer.from("..")),
    "Invalid raw component.",
  );
  return bytes;
}
export function frame(tag: number, ordinal: number, bytes: Uint8Array): Buffer {
  fact(
    Number.isInteger(tag) &&
      tag >= 1 &&
      tag <= 10 &&
      bytes.byteLength <= nativeWindow &&
      Number.isSafeInteger(ordinal) &&
      ordinal >= 0,
    "Frame header exceeds its bound.",
  );
  const header = Buffer.alloc(13);
  header[0] = tag;
  header.writeUInt32BE(bytes.byteLength, 1);
  header.writeBigUInt64BE(BigInt(ordinal), 5);
  return Buffer.concat([header, bytes]);
}
export function* framedJson(
  tag: 4 | 5 | 6 | 7 | 8 | 9,
  rows: Iterable<unknown>,
): Generator<Uint8Array> {
  yield magic;
  let ordinal = 0;
  const hash = createHash("sha256").update(magic);
  for (const row of rows) {
    const bytes = frame(tag, ordinal++, encodePublication(row));
    hash.update(bytes);
    yield bytes;
  }
  const end: EndFrame = {
    schema: "native-frame-seal/1",
    frameCount: String(ordinal),
    entryCount: "0",
    metadataBytes: "0",
    precedingSha256: hash.digest("hex"),
  };
  yield frame(10, ordinal, encodePublication(end));
}
export function plannedStream(
  chunks: Iterable<Uint8Array>,
  purpose: PlannedEvidence["purpose"],
  format: PlannedEvidence["format"],
): PlannedEvidence {
  let byteLength = 0;
  const hash = createHash("sha256");
  for (const chunk of chunks) {
    fact(
      chunk.byteLength <= maximumEvidenceBytes - byteLength,
      "Evidence exceeds 2 GiB.",
    );
    byteLength += chunk.byteLength;
    hash.update(chunk);
  }
  const value = {
    purpose,
    format,
    byteLength: String(byteLength),
    sha256: hash.digest("hex"),
  };
  return {
    kind: "planned",
    ...value,
    evidenceId: digest(value),
    chunkCount: Math.max(1, Math.ceil(byteLength / nativeWindow)),
  };
}
export const maximumPlanningAllocation = 112 * 1024 * 1024;

export class PlanningAllocation {
  private bytes = 0;
  charge(value: unknown): void {
    this.add(unsharedAllocation(value));
  }
  add(bytes: number): void {
    fact(
      Number.isSafeInteger(bytes) && bytes >= 0,
      "Invalid planning allocation.",
    );
    if (bytes > maximumPlanningAllocation - this.bytes)
      refuseNative(
        "capacity-exhausted",
        "Descriptor and index planning allocation exceeds its reserved budget.",
      );
    this.bytes += bytes;
  }
  get byteLength(): number {
    return this.bytes;
  }
  scoped<T>(run: () => T): T {
    const retained = this.bytes;
    try {
      return run();
    } finally {
      this.bytes = retained;
    }
  }
  *stream<T>(run: () => Iterable<T>): IterableIterator<T> {
    const retained = this.bytes;
    try {
      yield* run();
    } finally {
      this.bytes = retained;
    }
  }
}
export type Manifest = {
  entries: ManifestEntry[];
  paths: string[][];
  seal: EndFrame;
  planned: PlannedEvidence;
};
const sourceTimeBytes = 12;
export function captureSourceAccessTimes(
  manifest: Manifest,
  allocation: PlanningAllocation,
): string {
  const length = manifest.entries.length * sourceTimeBytes;
  allocation.add(128 + length * 4);
  const bytes = Buffer.alloc(length);
  for (const entry of manifest.entries) {
    const offset = entry.ordinal * sourceTimeBytes;
    const { seconds, nanoseconds } = signedTime(entry.atimeNs);
    bytes.writeBigInt64BE(seconds, offset);
    bytes.writeUInt32BE(Number(nanoseconds), offset + 8);
  }
  return bytes.toString("base64");
}

class SourceAccessTimeReplay {
  private readonly times: Buffer;
  private readonly preceding = createHash("sha256").update(magic);
  private readonly hash = createHash("sha256").update(magic);
  private length = magic.length;
  private seal?: EndFrame;

  constructor(encoded: string, allocation: PlanningAllocation) {
    allocation.add(128 + encoded.length * 3);
    this.times = Buffer.from(encoded, "base64");
    fact(
      this.times.length > 0 &&
        this.times.length % sourceTimeBytes === 0 &&
        this.times.toString("base64") === encoded,
      "Retained source access times are not a canonical vector.",
    );
  }

  member(entry: ManifestEntry): ManifestEntry {
    const offset = entry.ordinal * sourceTimeBytes;
    if (offset >= this.times.length)
      refuseNative(
        "source-changed",
        "Source membership exceeds the retained access times.",
      );
    const seconds = this.times.readBigInt64BE(offset);
    const nanos = this.times.readUInt32BE(offset + 8);
    fact(
      nanos < 1000000000,
      "Retained source access time has invalid nanoseconds.",
    );
    const atimeNs = String(seconds * 1000000000n + BigInt(nanos));
    return atimeNs === entry.atimeNs ? entry : { ...entry, atimeNs };
  }

  append(tag: number, bytes: Uint8Array): void {
    this.length += bytes.byteLength;
    fact(
      this.length <= maximumEvidenceBytes,
      "Restored evidence exceeds 2 GiB.",
    );
    if (tag !== 10) this.preceding.update(bytes);
    this.hash.update(bytes);
  }

  restoreSeal(raw: EndFrame): Uint8Array {
    if (
      BigInt(raw.entryCount) * BigInt(sourceTimeBytes) !==
      BigInt(this.times.length)
    )
      refuseNative(
        "source-changed",
        "Source membership differs from the retained access times.",
      );
    this.seal = { ...raw, precedingSha256: this.preceding.digest("hex") };
    return encodePublication(this.seal);
  }

  finish() {
    fact(this.seal, "Restored source representation has no seal.");
    return {
      seal: this.seal,
      length: this.length,
      sha256: this.hash.digest("hex"),
    };
  }
}

type FragmentValue = {
  entry: number;
  attribute: number;
  tag: number;
  name: string;
  total: number;
  offset: number;
  hash: Hash;
};
export class RepresentationReader {
  private pending = Buffer.alloc(0);
  private started = false;
  private ordinal = 0;
  private length = 0;
  private readonly hash = createHash("sha256");
  private readonly preceding = createHash("sha256");
  private metadataBytes = 0;
  private memberCount = 0;
  private fragment: FragmentValue | undefined;
  private values: { tag: number; name: string; value: MetadataValue }[] = [];
  private readonly entries: ManifestEntry[] = [];
  private readonly paths: string[][] = [];
  private readonly siblings = new Set<string>();
  private readonly activeParents: number[] = [];
  private descriptors: ReplayAllocation | undefined;
  private end: EndFrame | undefined;
  private readonly accessTimeReplay: SourceAccessTimeReplay | undefined;
  constructor(
    private readonly allocation: PlanningAllocation,
    private readonly onFrame?: (
      tag: number,
      ordinal: number,
      body: Uint8Array,
    ) => void,
    private readonly expected?: {
      manifest: Manifest;
      match: "stable" | "exact";
      onMember?: (entry: ManifestEntry) => void;
    },
    sourceAccessTimesBase64?: string,
  ) {
    if (sourceAccessTimesBase64 !== undefined)
      this.accessTimeReplay = new SourceAccessTimeReplay(
        sourceAccessTimesBase64,
        allocation,
      );
  }
  push(bytes: Uint8Array): void {
    fact(bytes.byteLength <= nativeWindow, "A scan pull exceeds 1 MiB.");
    fact(
      bytes.byteLength <= maximumEvidenceBytes - this.length,
      "Evidence exceeds 2 GiB.",
    );
    this.length += bytes.byteLength;
    this.hash.update(bytes);
    const input = Buffer.concat([this.pending, bytes]);
    let position = 0;
    if (!this.started) {
      if (input.length < 8) {
        this.pending = input;
        return;
      }
      fact(input.subarray(0, 8).equals(magic), "Invalid frame magic.");
      this.preceding.update(magic);
      position = 8;
      this.started = true;
    }
    while (input.length - position >= 13) {
      const tag = input[position],
        length = input.readUInt32BE(position + 1),
        ordinal = input.readBigUInt64BE(position + 5);
      fact(
        tag !== undefined &&
          tag >= 1 &&
          tag <= 10 &&
          length <= nativeWindow &&
          ordinal === BigInt(this.ordinal),
        "Invalid or discontinuous frame header.",
      );
      const end = position + 13 + length;
      if (input.length < end) break;
      fact(!this.end, "Trailing bytes after frame seal.");
      const encoded = input.subarray(position, end),
        body = encoded.subarray(13);
      if (tag !== 10) this.preceding.update(encoded);
      const restored = this.consume(tag, body);
      this.accessTimeReplay?.append(
        tag,
        restored === undefined ? encoded : frame(tag, this.ordinal, restored),
      );
      this.onFrame?.(tag, this.ordinal, body);
      this.ordinal++;
      position = end;
    }
    this.pending = Buffer.from(input.subarray(position));
    fact(
      this.pending.length <= nativeWindow + 13,
      "Partial frame exceeds its bound.",
    );
  }
  private finishFragment(): void {
    const f = this.fragment;
    if (!f) return;
    fact(f.offset === f.total, "Torn raw metadata value.");
    this.values.push({
      tag: f.tag,
      name: f.name,
      value: { byteLength: String(f.total), sha256: f.hash.digest("hex") },
    });
    this.fragment = undefined;
  }
  private consume(tag: number, body: Buffer): Uint8Array | undefined {
    if (tag === 2 || tag === 3) {
      fact(body.length >= 30, "Torn metadata fragment.");
      const entry = body.readBigUInt64BE(0),
        attribute = body.readUInt32BE(8),
        offset = body.readBigUInt64BE(12),
        total = body.readBigUInt64BE(20),
        nameLength = body.readUInt16BE(28);
      fact(
        entry === BigInt(this.memberCount) &&
          nameLength <= body.length - 30 &&
          total <= BigInt(tag === 2 ? nativeWindow : 33554432),
        "Metadata ordinal or length exceeds its bound.",
      );
      const name = body.subarray(30, 30 + nameLength),
        bytes = body.subarray(30 + nameLength);
      fact(
        tag === 2
          ? attribute === 0 && name.length === 0
          : name.length > 0 && !name.includes(0),
        "Metadata name or attribute binding differs.",
      );
      if (!this.fragment || offset === 0n) {
        this.finishFragment();
        const previous = this.values.at(-1);
        fact(
          tag === 2
            ? this.values.length === 0
            : attribute ===
                this.values.length - (this.values[0]?.tag === 2 ? 1 : 0) &&
                (!previous ||
                  previous.tag === 2 ||
                  Buffer.compare(Buffer.from(previous.name, "base64"), name) <
                    0),
          "Metadata attributes are duplicated or unordered.",
        );
        this.fragment = {
          entry: Number(entry),
          attribute,
          tag,
          name: name.toString("base64"),
          total: Number(total),
          offset: 0,
          hash: createHash("sha256"),
        };
      }
      const f = this.fragment;
      fact(
        f &&
          f.tag === tag &&
          f.attribute === attribute &&
          f.name === name.toString("base64") &&
          BigInt(f.offset) === offset &&
          BigInt(f.total) === total &&
          bytes.length <= f.total - f.offset,
        "Metadata fragment is discontinuous or substituted.",
      );
      fact(
        bytes.length > 0 || (f.total === 0 && f.offset === 0),
        "Empty nonterminal metadata fragment.",
      );
      f.hash.update(bytes);
      f.offset += bytes.length;
      this.metadataBytes += bytes.length;
      return;
    }
    this.finishFragment();
    if (tag === 1) {
      const entry = parseBytes(body, validateManifestEntry);
      fact(
        equalBytes(encodePublication(entry), body),
        "Noncanonical manifest JSON.",
      );
      fact(
        entry.ordinal === this.memberCount && entry.ordinal < 1000000,
        "Manifest membership ordinals differ.",
      );
      signedTime(entry.object.birthtimeNs);
      signedTime(entry.mtimeNs);
      signedTime(entry.ctimeNs);
      signedTime(entry.atimeNs);
      decimal(entry.object.device, 18446744073709551615n);
      decimal(entry.object.inode, 18446744073709551615n);
      decimal(entry.linkCount, 18446744073709551615n);
      decimal(entry.uid, 4294967295n);
      decimal(entry.gid, 4294967295n);
      decimal(entry.data.byteLength);
      fact(
        (entry.flags & ~(0x8000 | 0x1 | 0x40)) === 0,
        "Unsupported flag range.",
      );
      if (this.expected) {
        const expected = this.expected.manifest.entries[entry.ordinal];
        const fingerprint =
          this.expected.match === "exact" ? digest : sourceRowDigest;
        if (!expected || fingerprint(entry) !== fingerprint(expected))
          refuseNative(
            "source-changed",
            `Source identity, membership, data or required metadata changed at ordinal ${entry.ordinal}.`,
          );
      }
      const path = this.expected ? undefined : this.memberPath(entry);
      const acl = this.values[0];
      fact(
        acl?.tag === 2 && digest(acl.value) === digest(entry.acl),
        "ACL raw fragments differ from the manifest descriptor.",
      );
      const attrs = this.values.slice(1);
      fact(
        attrs.length === entry.attributes.length,
        "Missing raw attribute fragments.",
      );
      let names = 0;
      entry.attributes.forEach((a, i) => {
        const actual = attrs[i];
        fact(
          actual?.tag === 3 &&
            a.rawNameBase64 === actual.name &&
            digest(a.value) === digest(actual.value),
          "Raw attribute descriptor differs.",
        );
        names += Buffer.from(a.rawNameBase64, "base64").length;
      });
      fact(names <= nativeWindow, "Raw xattr names exceed 1 MiB.");
      const restored = this.accessTimeReplay?.member(entry) ?? entry;
      if (path !== undefined) {
        this.allocation.add(1024 + path.length * 16);
        this.descriptors ??= new ReplayAllocation((bytes) =>
          this.allocation.add(bytes),
        );
        this.entries.push(this.descriptors.retain(restored));
        this.paths.push(this.descriptors.retain(path));
        if (entry.object.kind === "directory")
          this.activeParents.push(entry.ordinal);
      }
      this.memberCount++;
      this.expected?.onMember?.(entry);
      this.values = [];
      return restored === entry ? undefined : encodePublication(restored);
    }
    fact(
      tag === 10 && this.values.length === 0,
      "Unexpected representation frame.",
    );
    const end = parseBytes(body, validateEndFrame);
    fact(
      equalBytes(encodePublication(end), body) &&
        end.frameCount === String(this.ordinal) &&
        end.entryCount === String(this.memberCount) &&
        end.metadataBytes === String(this.metadataBytes) &&
        end.precedingSha256 === this.preceding.digest("hex"),
      "Representation seal count or hash differs.",
    );
    this.end = end;
    return this.accessTimeReplay?.restoreSeal(end);
  }
  private memberPath(entry: ManifestEntry): string[] {
    let path: string[] = [];
    if (entry.ordinal === 0) {
      fact(
        entry.parentOrdinal === null &&
          entry.rawNameBase64 === null &&
          entry.object.kind === "directory",
        "Invalid payload root membership.",
      );
    } else {
      fact(
        entry.parentOrdinal !== null &&
          entry.parentOrdinal < entry.ordinal &&
          entry.rawNameBase64 !== null,
        "Missing earlier membership parent.",
      );
      const parent = this.entries[entry.parentOrdinal];
      fact(
        parent?.object.kind === "directory",
        "Membership parent is not a directory.",
      );
      rawName(entry.rawNameBase64);
      const parentPath = this.paths[entry.parentOrdinal];
      fact(parentPath, "Parent path is absent.");
      path = [...parentPath, entry.rawNameBase64];
      while (
        this.activeParents.at(-1) !== entry.parentOrdinal &&
        this.activeParents.length
      )
        this.activeParents.pop();
      fact(
        this.activeParents.length > 0,
        "Membership re-enters a closed subtree.",
      );
      const key = `${entry.parentOrdinal}:${entry.rawNameBase64}`;
      fact(!this.siblings.has(key), "Duplicate raw membership.");
      this.siblings.add(key);
    }
    fact(
      path.length <= 256 &&
        path.reduce((n, s) => n + Buffer.from(s, "base64").length + 1, 0) <=
          16385,
      "Relative membership path exceeds its bound.",
    );
    return path;
  }
  private finishFrames(
    purpose: PlannedEvidence["purpose"],
  ): Pick<Manifest, "seal" | "planned"> {
    fact(
      this.started &&
        this.end &&
        this.pending.length === 0 &&
        this.memberCount > 0,
      "Unsealed or torn representation.",
    );
    const restored = this.accessTimeReplay?.finish();
    const length = restored?.length ?? this.length;
    const values = {
      purpose,
      format: "native-representation/1" as const,
      byteLength: String(length),
      sha256: restored?.sha256 ?? this.hash.digest("hex"),
    };
    return {
      seal: restored?.seal ?? this.end,
      planned: {
        kind: "planned",
        ...values,
        evidenceId: digest(values),
        chunkCount: Math.ceil(length / nativeWindow),
      },
    };
  }
  finish(purpose: PlannedEvidence["purpose"]): Manifest {
    fact(
      !this.expected,
      "Expected representation readers do not retain new member descriptions.",
    );
    return {
      entries: this.entries,
      paths: this.paths,
      ...this.finishFrames(purpose),
    };
  }

  finishValidation(
    purpose: PlannedEvidence["purpose"],
  ): Pick<Manifest, "seal" | "planned"> {
    fact(this.expected, "No reference representation was selected.");
    if (this.memberCount !== this.expected.manifest.entries.length)
      refuseNative("source-changed", "Complete source membership changed.");
    return this.finishFrames(purpose);
  }
}
export function* scanWindows(
  native: PublicationNative,
  cursor: ScanCursor,
): Generator<Uint8Array> {
  let failure: unknown;
  try {
    for (;;) {
      const value = sourceValue(
        native.readScanWindowSync({ cursor, maximumBytes: nativeWindow }),
      );
      if (value.kind === "complete") break;
      yield value.bytes;
    }
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    const closed = native.closeScanSync({ cursor });
    if (closed.kind !== "ok" && !failure) sourceValue(closed);
  }
}
