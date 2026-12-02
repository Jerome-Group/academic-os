import type {
  MetadataDurable,
  SetterObservation,
} from "./generated/native-source-contract-1.js";
import { canonicalBase64 } from "./codec.js";
import { fact, signedTime } from "./native-source-framing.js";

const operations = [
  "metadata-copy",
  "raw-xattr-set",
  "raw-xattr-remove",
  "provenance-set",
  "provenance-remove",
  "chown",
  "chmod",
  "futimens",
  "birthtime",
  "flags",
  "object-sync",
  "recovered-object-sync",
] as const;
const timeOffset = 9;
const digestOffset = timeOffset + 30;
const rowSize = digestOffset + 32;
const maximumCount = 65544;

export function maximumSetterEvidenceLength(attributeCount: number): number {
  return (
    4 * Math.ceil((rowSize * Math.min(maximumCount, attributeCount + 12)) / 3)
  );
}

export function encodeSetterObservations(
  observations: readonly SetterObservation[],
  attributeCount: number,
): string {
  const length = observations.length * rowSize;
  fact(
    length > 0 &&
      4 * Math.ceil(length / 3) <= maximumSetterEvidenceLength(attributeCount),
    "Native setter observations exceed their reserved width.",
  );
  const bytes = Buffer.alloc(length);
  for (const [index, observation] of observations.entries()) {
    const offset = index * rowSize;
    const operation = operations.indexOf(observation.operation);
    const birthtime = observation.observedIdentity.birthtimeNs;
    signedTime(birthtime);
    fact(
      operation >= 0 && observation.step === index,
      "Unknown native setter observation.",
    );
    bytes.writeUInt8(operation, offset);
    bytes.writeInt32BE(observation.returnCode, offset + 1);
    bytes.writeUInt32BE(observation.nativeErrno, offset + 5);
    bytes.write(birthtime, offset + timeOffset, 30, "ascii");
    bytes.write(observation.readbackDigest, offset + digestOffset, 32, "hex");
  }
  return bytes.toString("base64");
}

export function* readSetterObservations(
  record: MetadataDurable,
  mechanismDigest: string,
): Generator<SetterObservation> {
  fact(
    canonicalBase64(record.setterObservations),
    "Noncanonical native setter observations.",
  );
  const bytes = Buffer.from(record.setterObservations, "base64");
  fact(
    bytes.length > 0 &&
      bytes.length % rowSize === 0 &&
      bytes.length <= maximumCount * rowSize,
    "Invalid native setter observation width.",
  );
  for (let offset = 0; offset < bytes.length; offset += rowSize) {
    const operation = operations[bytes.readUInt8(offset)];
    const time = bytes.subarray(offset + timeOffset, offset + digestOffset);
    const end = time.indexOf(0);
    const birthtimeNs = time
      .subarray(0, end === -1 ? time.length : end)
      .toString("utf8");
    signedTime(birthtimeNs);
    fact(
      operation &&
        (end === -1 || time.subarray(end).every((value) => value === 0)),
      "Invalid native setter observation.",
    );
    yield {
      step: offset / rowSize,
      operation,
      returnCode: bytes.readInt32BE(offset + 1),
      nativeErrno: bytes.readUInt32BE(offset + 5),
      observedIdentity: { ...record.readback, birthtimeNs },
      readbackDigest: bytes.toString(
        "hex",
        offset + digestOffset,
        offset + rowSize,
      ),
      mechanismDigest,
    };
  }
}
