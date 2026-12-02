import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { seedTemplatePath } from "../contract/pinned-documents.js";
import { encodeCanonicalJson, sha256 } from "../controls/canonical-json.js";
import {
  currentPublicationRelease,
  maximumPublicationFileBytes,
} from "../controls-publication/index.js";
import { historicalProjectionRefusal } from "../migration/detached-historical-archive.js";
import { readMigrationPacketBytes } from "../migration/read-migration-packet.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";

export const historicalDigest = /^[a-f0-9]{64}$/u;
export const historicalProjectionFlags = [
  "--input",
  "--input-sha256",
  "--release-sha256",
  "--acceptance-sha256",
];

type HistoricalReport = { readonly outcome: "refused" | "projected" };

const templateRoot = fileURLToPath(
  new URL("../../../seed-templates", import.meta.url),
);
const preferencesTemplate = seedTemplatePath("teachingPreferences");

async function governingPinDigest() {
  if ((await realpath(templateRoot).catch(() => undefined)) !== templateRoot)
    return undefined;
  const [pin] = await observeControlFiles(templateRoot, [preferencesTemplate]);
  return pin?.kind === "file" ? sha256(pin.bytes) : undefined;
}

export async function projectWithGoverningPin(
  expectedSha256: string,
  project: () => HistoricalReport,
): Promise<HistoricalReport> {
  if ((await governingPinDigest()) !== expectedSha256)
    return historicalProjectionRefusal("governing-preferences-mismatch");
  const projection = project();
  if (
    projection.outcome === "projected" &&
    (await governingPinDigest()) !== expectedSha256
  )
    return historicalProjectionRefusal("governing-preferences-changed");
  return projection;
}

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
