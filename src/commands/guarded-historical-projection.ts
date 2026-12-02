import {
  currentPublicationRelease,
  maximumPublicationFileBytes,
} from "../controls-publication/index.js";
import { encodeCanonicalJson, sha256 } from "../controls/canonical-json.js";
import { historicalProjectionRefusal } from "../migration/detached-historical-archive.js";
import { readMigrationPacketBytes } from "../migration/read-migration-packet.js";

export const historicalDigest = /^[a-f0-9]{64}$/u;
export const historicalProjectionFlags = [
  "--input",
  "--input-sha256",
  "--release-sha256",
  "--acceptance-sha256",
];

type HistoricalReport = { readonly outcome: "refused" | "projected" };

export async function runGuardedHistoricalProjection(input: {
  path: string;
  packetSha256: string;
  releaseSha256: string;
  project: (bytes: Uint8Array) => HistoricalReport | Promise<HistoricalReport>;
}) {
  const { path, packetSha256, releaseSha256, project } = input;
  const refuse = historicalProjectionRefusal;
  const packetBytes = await readMigrationPacketBytes(path).catch(
    () => undefined,
  );
  let report: HistoricalReport = refuse("archive-packet-mismatch");
  if (packetBytes && sha256(packetBytes) === packetSha256) {
    const release = await currentPublicationRelease().catch(() => undefined);
    report =
      release === releaseSha256
        ? await project(packetBytes)
        : refuse("projection-release-mismatch");
  }
  if (report.outcome === "projected") {
    const current = await readMigrationPacketBytes(path).catch(() => undefined);
    if (!current || sha256(current) !== packetSha256)
      report = refuse("archive-packet-changed");
  }
  let output = encodeCanonicalJson(report);
  if (output.byteLength + 1 > maximumPublicationFileBytes) {
    report = refuse("projection-output-too-large");
    output = encodeCanonicalJson(report);
  }
  process.stdout.write(Buffer.concat([output, Buffer.from("\n")]));
  if (report.outcome === "refused") process.exitCode = 2;
}
