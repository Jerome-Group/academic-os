import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { artifact, request } from "../naming/fixtures.js";
import { runCli } from "../support/run-cli.js";

const hash = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  return `{${Object.entries(value)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
    .join(",")}}`;
}

test("compiles exact native observations and leaves both synthetic roots unchanged", async (t) => {
  const privateRoot = await mkdtemp(
    join(tmpdir(), "academic-os-artifact-plan-"),
  );
  t.after(() => rm(privateRoot, { recursive: true, force: true }));
  const sourceRoot = join(privateRoot, "source");
  const destinationRoot = join(privateRoot, "destination");
  const packetPath = join(privateRoot, "packet.json");
  const filename = "Synthetic_Source_1.pdf";
  const sourceFile = join(sourceRoot, "issued", filename);
  const destinationFile = join(destinationRoot, "other.txt");
  await mkdir(join(sourceRoot, "issued"), { recursive: true });
  await mkdir(join(sourceRoot, "retained", "empty"), { recursive: true });
  await mkdir(destinationRoot);
  await writeFile(sourceFile, "synthetic source");
  await writeFile(destinationFile, "synthetic destination");
  const rootId = async (path: string) => {
    const info = await stat(path, { bigint: true });
    return hash(`${info.dev}:${info.ino}`);
  };

  const sourceBytes = await readFile(sourceFile);
  const member = {
    kind: "regular",
    pathHex: Buffer.from(`issued/${filename}`).toString("hex"),
    byteLength: sourceBytes.length,
    byteSha256: hash(sourceBytes),
  };
  const naming = request([
    artifact({
      source: { ...artifact().source, id: `source:${hash(canonical(member))}` },
    }),
  ]);
  naming.occupiedPaths = [{ kind: "file", path: "other.txt" }];
  const members = [
    { kind: "directory", pathHex: "" },
    { kind: "directory", pathHex: Buffer.from("issued").toString("hex") },
    member,
    { kind: "directory", pathHex: Buffer.from("retained").toString("hex") },
    {
      kind: "directory",
      pathHex: Buffer.from("retained/empty").toString("hex"),
    },
  ];
  const packet = {
    schemaVersion: 1,
    source: {
      rootId: await rootId(sourceRoot),
      admissionSha256: hash("synthetic admission"),
      receiptSha256: hash("synthetic receipt"),
      preservationPolicySha256: hash("synthetic preservation policy"),
      manifestSha256: hash(canonical(members)),
      members,
    },
    destination: {
      rootId: await rootId(destinationRoot),
      headSha256: hash("synthetic destination head"),
      occupiedPaths: naming.occupiedPaths,
    },
    naming,
  };
  const sourceSha256 = hash(canonical(packet.source));
  const destinationSha256 = hash(canonical(packet.destination));
  async function compile(
    input: unknown = packet,
    expectedSource = sourceSha256,
    expectedDestination = destinationSha256,
  ) {
    await writeFile(packetPath, JSON.stringify(input));
    return runCli(
      "migration",
      "plan-native-artifacts",
      "--input",
      packetPath,
      "--source-sha256",
      expectedSource,
      "--destination-sha256",
      expectedDestination,
      "--json",
    );
  }
  async function refused(
    result: Awaited<ReturnType<typeof compile>>,
    code: string,
  ) {
    assert.equal(result.exitCode, 2, result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      code,
    });
  }

  const first = await compile();
  assert.equal(first.exitCode, 0, first.stdout);
  const report = JSON.parse(first.stdout);
  assert.equal(report.plan.authority, "unadmitted");
  assert.equal(report.outcome, "compiled");
  assert.equal(first.stdout, `${canonical(report)}\n`);
  assert.equal(report.planSha256, hash(canonical(report.plan)));
  assert.deepEqual(report.plan.operations, [
    {
      kind: "copy-regular",
      source: member,
      classification: naming.artifacts[0],
      destinationPath:
        "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_01_Synthetic_Clean.pdf",
    },
  ]);
  assert.equal((await compile()).stdout, first.stdout);
  const reordered = structuredClone(packet);
  reordered.source.members.reverse();
  assert.equal((await compile(reordered)).stdout, first.stdout);

  for (const key of [
    "admissionSha256",
    "receiptSha256",
    "manifestSha256",
    "preservationPolicySha256",
  ] as const) {
    const changed = structuredClone(packet);
    changed.source[key] = hash("substitution");
    await refused(await compile(changed), "stale-source");
  }
  const changed = structuredClone(packet);
  changed.destination.headSha256 = hash("new head");
  await refused(await compile(changed), "stale-destination");

  const sameRoot = structuredClone(packet);
  sameRoot.destination.rootId = sameRoot.source.rootId;
  await refused(
    await compile(
      sameRoot,
      sourceSha256,
      hash(canonical(sameRoot.destination)),
    ),
    "same-root",
  );
  const missing = structuredClone(packet);
  missing.naming.artifacts = [];
  await refused(await compile(missing), "incomplete-classification");
  const droppedSubtree = structuredClone(packet);
  droppedSubtree.source.members.splice(3, 2);
  await refused(
    await compile(droppedSubtree, hash(canonical(droppedSubtree.source))),
    "source-manifest-mismatch",
  );
  const staleClassification = structuredClone(packet);
  staleClassification.source.members[2] = {
    ...member,
    byteSha256: hash("changed member"),
  };
  staleClassification.source.manifestSha256 = hash(
    canonical(staleClassification.source.members),
  );
  await refused(
    await compile(
      staleClassification,
      hash(canonical(staleClassification.source)),
    ),
    "incomplete-classification",
  );
  const orphan = structuredClone(packet);
  orphan.source.members.splice(1, 1);
  orphan.source.manifestSha256 = hash(canonical(orphan.source.members));
  await refused(
    await compile(orphan, hash(canonical(orphan.source))),
    "invalid-source-membership",
  );

  const collision = structuredClone(packet);
  const occupancy = [
    { kind: "file" as const, path: report.plan.operations[0].destinationPath },
  ];
  const detached = structuredClone(packet);
  detached.destination.occupiedPaths = occupancy;
  detached.naming.occupiedPaths = occupancy;
  await refused(
    await compile(
      detached,
      sourceSha256,
      hash(canonical(detached.destination)),
    ),
    "inconsistent-occupancy",
  );
  const completeOccupancy = [
    { kind: "directory" as const, path: "10 Learning Materials" },
    {
      kind: "directory" as const,
      path: "10 Learning Materials/10 Lecture Materials",
    },
    ...occupancy,
  ];
  collision.destination.occupiedPaths = completeOccupancy;
  await refused(
    await compile(
      collision,
      sourceSha256,
      hash(canonical(collision.destination)),
    ),
    "inconsistent-occupancy",
  );
  collision.naming.occupiedPaths = completeOccupancy;
  await refused(
    await compile(
      collision,
      sourceSha256,
      hash(canonical(collision.destination)),
    ),
    "unresolved-naming",
  );
  await refused(
    await compile({ ...packet, authority: "admitted" }),
    "invalid-input",
  );

  assert.deepEqual((await readdir(sourceRoot)).sort(), ["issued", "retained"]);
  assert.deepEqual(await readdir(join(sourceRoot, "retained")), ["empty"]);
  assert.deepEqual(await readdir(join(sourceRoot, "retained", "empty")), []);
  assert.deepEqual(await readdir(join(sourceRoot, "issued")), [filename]);
  assert.deepEqual(await readFile(sourceFile), sourceBytes);
  assert.deepEqual(await readdir(destinationRoot), ["other.txt"]);
  assert.equal(
    await readFile(destinationFile, "utf8"),
    "synthetic destination",
  );
});
