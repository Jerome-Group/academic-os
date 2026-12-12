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

const pathHex = (path: string) => Buffer.from(path, "utf8").toString("hex");

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  return `{${Object.entries(value)
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
    .join(",")}}`;
}

test("archives explicit Finder metadata while preserving its bound membership and evidence", async (t) => {
  const privateRoot = await mkdtemp(join(tmpdir(), "academic-os-finder-plan-"));
  t.after(() => rm(privateRoot, { recursive: true, force: true }));
  const packetPath = join(privateRoot, "packet.json");
  const sourceRoot = join(privateRoot, "source");
  const destinationRoot = join(privateRoot, "destination");
  await mkdir(join(sourceRoot, "notes"), { recursive: true });
  await mkdir(destinationRoot);
  await writeFile(join(destinationRoot, "existing.txt"), "destination");
  const icon = "Icon\r";
  const directory = (path: string) => ({
    kind: "directory" as const,
    pathHex: pathHex(path),
  });
  const directories = [directory(""), directory("notes")];
  const markers = await Promise.all(
    [icon, `notes/${icon}`].map(async (path) => {
      await writeFile(join(sourceRoot, path), "");
      const bytes = await readFile(join(sourceRoot, path));
      return {
        kind: "regular" as const,
        pathHex: pathHex(path),
        byteLength: bytes.length,
        byteSha256: hash(bytes),
      };
    }),
  );
  const [rootMarker, nestedMarker] = markers;
  assert.ok(rootMarker && nestedMarker);

  const naming = request([]);
  naming.occupiedPaths = [{ kind: "file", path: "existing.txt" }];
  const destination = {
    rootId: hash("destination root"),
    headSha256: hash("destination head"),
    occupiedPaths: naming.occupiedPaths,
  };
  const evidence = ["observed at the mount", "classified as Finder marker"];
  function packet(members = [...directories, ...markers]) {
    const sorted = [...members].sort((left, right) =>
      Buffer.compare(
        Buffer.from(left.pathHex, "hex"),
        Buffer.from(right.pathHex, "hex"),
      ),
    );
    return {
      schemaVersion: 2,
      source: {
        rootId: hash("source root"),
        admissionSha256: hash("admission"),
        receiptSha256: hash("receipt"),
        preservationPolicySha256: hash("policy"),
        manifestSha256: hash(canonical(sorted)),
        members: sorted,
      },
      destination,
      naming,
      retain: markers.map(({ pathHex }) => ({
        pathHex,
        reason: "mount-artifact",
        evidence: [...evidence],
      })),
    };
  }
  async function compile(
    input = packet(),
    sourceSha256 = hash(canonical(input.source)),
  ) {
    const bytes = JSON.stringify(input);
    await writeFile(packetPath, bytes);
    const result = await runCli(
      "migration",
      "plan-native-artifacts",
      "--input",
      packetPath,
      "--source-sha256",
      sourceSha256,
      "--destination-sha256",
      hash(canonical(destination)),
      "--json",
    );
    assert.equal(await readFile(packetPath, "utf8"), bytes);
    return result;
  }
  const initial = packet();
  const first = await compile(initial);
  assert.equal(first.exitCode, 0, first.stdout);
  const result = JSON.parse(first.stdout);
  assert.equal(result.schemaVersion, 2);
  assert.equal(result.outcome, "compiled");
  assert.equal(result.plan.authority, "unadmitted");
  assert.equal(result.planSha256, hash(canonical(result.plan)));
  assert.deepEqual(result.plan.source, {
    observationSha256: hash(canonical(initial.source)),
    rootId: initial.source.rootId,
    admissionSha256: initial.source.admissionSha256,
    receiptSha256: initial.source.receiptSha256,
    manifestSha256: initial.source.manifestSha256,
    preservationPolicySha256: initial.source.preservationPolicySha256,
  });
  assert.equal(
    result.plan.destination.observationSha256,
    hash(canonical(destination)),
  );
  assert.deepEqual(result.plan.sourceDirectories, directories);
  assert.deepEqual(
    result.plan.operations,
    markers.map((source) => ({
      kind: "archive-mount-artifact",
      source,
      evidence: [...evidence].sort(),
    })),
  );
  const reordered = packet();
  reordered.source.members.reverse();
  reordered.retain.reverse();
  for (const item of reordered.retain) item.evidence.reverse();
  assert.equal((await compile()).stdout, first.stdout);
  assert.equal(
    (await compile(reordered, hash(canonical(initial.source)))).stdout,
    first.stdout,
  );

  async function refuse(
    input: ReturnType<typeof packet>,
    code = "invalid-retention",
  ) {
    const result = await compile(input);
    assert.equal(result.exitCode, 2, result.stdout);
    assert.deepEqual(JSON.parse(result.stdout), {
      schemaVersion: 1,
      outcome: "refused",
      code,
    });
  }
  const missingMember = packet();
  missingMember.source.members.pop();
  await refuse(missingMember, "source-manifest-mismatch");
  const missingDecision = packet();
  missingDecision.retain.pop();
  await refuse(missingDecision);
  const duplicateDecision = packet();
  duplicateDecision.retain.push(...duplicateDecision.retain);
  await refuse(duplicateDecision);
  const missingEvidence = packet();
  const [firstDecision] = missingEvidence.retain;
  assert.ok(firstDecision);
  firstDecision.evidence = [];
  await refuse(missingEvidence, "invalid-input");
  const missingParent = packet([directory(""), ...markers]);
  await refuse(missingParent, "invalid-source-membership");
  const unsafeParent = "notes／display";
  const unsafeMarker = {
    ...nestedMarker,
    pathHex: pathHex(`${unsafeParent}/${icon}`),
  };
  const unsafeTree = packet([
    directory(""),
    directory(unsafeParent),
    rootMarker,
    unsafeMarker,
  ]);
  const [, unsafeDecision] = unsafeTree.retain;
  assert.ok(unsafeDecision);
  unsafeDecision.pathHex = unsafeMarker.pathHex;
  await refuse(unsafeTree);

  const nonemptyRoot = join(privateRoot, "nonempty");
  const directoryRoot = join(privateRoot, "directory");
  await mkdir(nonemptyRoot);
  await mkdir(join(directoryRoot, icon), { recursive: true });
  await writeFile(join(nonemptyRoot, icon), "x");
  const nonemptyBytes = await readFile(join(nonemptyRoot, icon));
  assert.ok((await stat(join(directoryRoot, icon))).isDirectory());
  for (const wrongMember of [
    directory(icon),
    {
      ...rootMarker,
      byteLength: nonemptyBytes.length,
      byteSha256: hash(nonemptyBytes),
    },
    { ...rootMarker, byteLength: nonemptyBytes.length },
    { ...rootMarker, byteSha256: hash("different bytes") },
    ...["Icon", "icon\r", "Icon\n", "other\r", ".DS_Store"].map((name) => ({
      ...rootMarker,
      pathHex: pathHex(name),
    })),
  ]) {
    const input = packet([...directories, nestedMarker, wrongMember]);
    const [decision] = input.retain;
    assert.ok(decision);
    decision.pathHex = wrongMember.pathHex;
    await refuse(input);
  }
  for (const reason of ["unchanged-material", "reserved-control"]) {
    const input = packet();
    const [decision] = input.retain;
    assert.ok(decision);
    decision.reason = reason;
    await refuse(input);
  }

  const desktopPath = "notes/.DS_Store";
  const desktopBytes = Buffer.from("00000001427564314465736b746f70", "hex");
  await writeFile(join(sourceRoot, desktopPath), desktopBytes);
  const desktop = {
    kind: "regular" as const,
    pathHex: pathHex(desktopPath),
    byteLength: desktopBytes.length,
    byteSha256: hash(desktopBytes),
  };
  const desktopInput = packet([...directories, ...markers, desktop]);
  desktopInput.retain.push({
    pathHex: desktop.pathHex,
    reason: "unchanged-material",
    evidence: [...evidence],
  });
  const retainedDesktop = await compile(desktopInput);
  assert.equal(retainedDesktop.exitCode, 0, retainedDesktop.stdout);
  assert.deepEqual(
    JSON.parse(retainedDesktop.stdout).plan.operations.find(
      ({ source }: { source: { pathHex: string } }) =>
        source.pathHex === desktop.pathHex,
    ),
    {
      kind: "copy-retained-regular",
      source: desktop,
      destinationPath: desktopPath,
      evidence: [...evidence].sort(),
    },
  );
  const desktopDisposition = desktopInput.retain.at(-1);
  assert.ok(desktopDisposition);
  desktopDisposition.reason = "mount-artifact";
  const archivedDesktop = await compile(desktopInput);
  assert.equal(archivedDesktop.exitCode, 0, archivedDesktop.stdout);
  assert.deepEqual(
    JSON.parse(archivedDesktop.stdout).plan.operations.find(
      ({ source }: { source: { pathHex: string } }) =>
        source.pathHex === desktop.pathHex,
    ),
    {
      kind: "archive-mount-artifact",
      source: desktop,
      evidence: [...evidence].sort(),
    },
  );
  assert.equal((await compile(desktopInput)).stdout, archivedDesktop.stdout);
  assert.deepEqual(await readFile(join(sourceRoot, desktopPath)), desktopBytes);

  for (const parents of [
    [".academic-os"],
    [".ACADEMIC-OS", ".ACADEMIC-OS/sub"],
  ]) {
    const privateIcon: typeof rootMarker = {
      ...rootMarker,
      pathHex: pathHex(`${parents.at(-1)}/${icon}`),
    };
    const privateIconInput = packet([
      ...directories,
      ...markers,
      ...parents.map(directory),
      privateIcon,
    ]);
    privateIconInput.retain.push({
      pathHex: privateIcon.pathHex,
      reason: "mount-artifact",
      evidence,
    });
    await refuse(privateIconInput);
    const decision = privateIconInput.retain.at(-1);
    assert.ok(decision);
    decision.reason = "reserved-control";
    const privateIconResult = await compile(privateIconInput);
    assert.equal(privateIconResult.exitCode, 0, privateIconResult.stdout);
    assert.deepEqual(
      JSON.parse(privateIconResult.stdout).plan.operations.find(
        ({ source }: { source: { pathHex: string } }) =>
          source.pathHex === privateIcon.pathHex,
      ),
      {
        kind: "archive-control",
        source: privateIcon,
        evidence: [...evidence].sort(),
      },
    );
  }
  for (const parent of ["bad\rname", "bad\\name"]) {
    const marker = { ...rootMarker, pathHex: pathHex(`${parent}/${icon}`) };
    const input = packet([
      ...directories,
      ...markers,
      directory(parent),
      marker,
    ]);
    input.retain.push({
      pathHex: marker.pathHex,
      reason: "mount-artifact",
      evidence,
    });
    await refuse(input);
  }

  const privateDesktop = {
    ...desktop,
    pathHex: pathHex(".academic-os/.DS_Store"),
  };
  const privateInput = packet([
    ...directories,
    ...markers,
    directory(".academic-os"),
    privateDesktop,
  ]);
  const privateDisposition = {
    pathHex: privateDesktop.pathHex,
    reason: "mount-artifact",
    evidence: [...evidence],
  };
  privateInput.retain.push(privateDisposition);
  await refuse(privateInput);
  privateDisposition.reason = "reserved-control";
  const privateArchive = await compile(privateInput);
  assert.equal(privateArchive.exitCode, 0, privateArchive.stdout);
  assert.deepEqual(
    JSON.parse(privateArchive.stdout).plan.operations.find(
      ({ source }: { source: { pathHex: string } }) =>
        source.pathHex === privateDesktop.pathHex,
    ),
    {
      kind: "archive-control",
      source: privateDesktop,
      evidence: [...evidence].sort(),
    },
  );

  assert.deepEqual(
    (await readdir(sourceRoot, { encoding: "buffer" })).sort(Buffer.compare),
    [Buffer.from(icon), Buffer.from("notes")],
  );
  assert.deepEqual(
    (await readdir(join(sourceRoot, "notes"), { encoding: "buffer" })).sort(
      Buffer.compare,
    ),
    [Buffer.from(".DS_Store"), Buffer.from(icon)],
  );
  for (const { pathHex: raw, byteSha256 } of markers) {
    assert.equal(
      hash(
        await readFile(
          join(sourceRoot, Buffer.from(raw, "hex").toString("utf8")),
        ),
      ),
      byteSha256,
    );
  }
  assert.deepEqual(await readFile(join(nonemptyRoot, icon)), nonemptyBytes);
  assert.deepEqual(await readdir(join(directoryRoot, icon)), []);
  assert.deepEqual(await readdir(destinationRoot), ["existing.txt"]);
  assert.equal(
    await readFile(join(destinationRoot, "existing.txt"), "utf8"),
    "destination",
  );
});

test("plans mixed artifact, retained file and reserved-control dispositions", async (t) => {
  const privateRoot = await mkdtemp(join(tmpdir(), "academic-os-retention-"));
  t.after(() => rm(privateRoot, { recursive: true, force: true }));
  const packetPath = join(privateRoot, "packet.json");
  const sourceRoot = join(privateRoot, "source");
  const destinationRoot = join(privateRoot, "destination");
  const directories = [
    "",
    ".academic-os",
    "00 Module Admin",
    "empty",
    "issued",
    "notes",
  ];
  for (const path of directories) await mkdir(join(sourceRoot, path));
  await mkdir(destinationRoot);
  async function member(path: string, content: string) {
    await writeFile(join(sourceRoot, path), content);
    const bytes = await readFile(join(sourceRoot, path));
    return {
      kind: "regular" as const,
      pathHex: pathHex(path),
      byteLength: bytes.length,
      byteSha256: hash(bytes),
    };
  }
  const artifactFile = await member(
    "issued/Synthetic_Source_1.pdf",
    "artifact",
  );
  const retainedFile = await member("notes/readme.md", "retained");
  const controlFile = await member("AGENTS.md", "control");
  const definition = await member(
    "00 Module Admin/10 Module Definition.yaml",
    "definition",
  );
  const privateRecord = await member(
    ".academic-os/retained.json",
    "private record",
  );
  const directory = (path: string) => ({
    kind: "directory" as const,
    pathHex: pathHex(path),
  });
  function sortMembers<Member extends { pathHex: string }>(members: Member[]) {
    return members.sort((left, right) =>
      Buffer.compare(Buffer.from(left.pathHex), Buffer.from(right.pathHex)),
    );
  }
  const members = sortMembers([
    ...directories.map(directory),
    artifactFile,
    retainedFile,
    controlFile,
    definition,
    privateRecord,
  ]);
  const naming = request([
    artifact({
      source: {
        ...artifact().source,
        id: `source:${hash(canonical(artifactFile))}`,
      },
    }),
  ]);
  const packet = {
    schemaVersion: 2,
    source: {
      rootId: hash("source root"),
      admissionSha256: hash("admission"),
      receiptSha256: hash("receipt"),
      preservationPolicySha256: hash("policy"),
      manifestSha256: hash(canonical(members)),
      members,
    },
    destination: {
      rootId: hash("destination root"),
      headSha256: null,
      occupiedPaths: naming.occupiedPaths,
    },
    naming,
    retain: [
      ...[controlFile, definition, privateRecord].map(({ pathHex: path }) => ({
        pathHex: path,
        reason: "reserved-control",
        evidence: ["fixed Module control path"],
      })),
      {
        pathHex: retainedFile.pathHex,
        reason: "unchanged-material",
        evidence: ["retain accompanying notes"],
      },
    ],
  };
  const sourceSha256 = hash(canonical(packet.source));
  const destinationSha256 = hash(canonical(packet.destination));
  async function compile(
    input = packet,
    expected = { source: sourceSha256, destination: destinationSha256 },
  ) {
    await writeFile(packetPath, JSON.stringify(input));
    const result = await runCli(
      "migration",
      "plan-native-artifacts",
      "--input",
      packetPath,
      "--source-sha256",
      expected.source,
      "--destination-sha256",
      expected.destination,
      "--json",
    );
    assert.equal(await readFile(packetPath, "utf8"), JSON.stringify(input));
    return result;
  }
  const first = await compile();
  assert.equal(first.exitCode, 0, first.stdout);
  const result = JSON.parse(first.stdout);
  assert.equal(result.schemaVersion, 2);
  assert.equal(result.plan.authority, "unadmitted");
  assert.equal(result.planSha256, hash(canonical(result.plan)));
  assert.deepEqual(
    result.plan.sourceDirectories.map(
      ({ pathHex: path }: { pathHex: string }) => path,
    ),
    directories.map(pathHex),
  );
  assert.deepEqual(
    result.plan.operations.map(({ kind }: { kind: string }) => kind),
    [
      "archive-control",
      "archive-control",
      "archive-control",
      "copy-retained-regular",
      "copy-regular",
    ],
  );
  for (const [index, file] of [
    privateRecord,
    definition,
    controlFile,
  ].entries()) {
    assert.deepEqual(result.plan.operations[index].source, file);
    assert.equal(result.plan.operations[index].destinationPath, undefined);
  }
  assert.deepEqual(result.plan.operations[3].source, retainedFile);
  assert.equal(result.plan.operations[3].destinationPath, "notes/readme.md");
  const reordered = structuredClone(packet);
  reordered.source.members.reverse();
  reordered.retain.reverse();
  assert.equal((await compile(reordered)).stdout, first.stdout);

  async function refuse(
    input: typeof packet,
    code: string,
    expected = { source: sourceSha256, destination: destinationSha256 },
  ) {
    const observed = await compile(input, expected);
    assert.equal(observed.exitCode, 2, observed.stdout);
    assert.equal(JSON.parse(observed.stdout).code, code);
    assert.equal(JSON.parse(observed.stdout).plan, undefined);
  }
  const missing = structuredClone(packet);
  missing.retain.shift();
  await refuse(missing, "invalid-retention");
  const duplicate = structuredClone(packet);
  duplicate.retain.push(...duplicate.retain);
  await refuse(duplicate, "invalid-retention");
  const claimed = structuredClone(packet);
  const [archived] = claimed.retain;
  assert.ok(archived);
  archived.reason = "unchanged-material";
  await refuse(claimed, "invalid-retention");
  const stale = structuredClone(packet);
  stale.source.receiptSha256 = hash("replaced receipt");
  await refuse(stale, "stale-source");
  const collision = structuredClone(packet);
  const occupied = [{ kind: "directory" as const, path: "Notes" }];
  collision.destination.occupiedPaths = occupied;
  collision.naming.occupiedPaths = occupied;
  await refuse(collision, "retention-collision", {
    source: sourceSha256,
    destination: hash(canonical(collision.destination)),
  });
  const doubleDisposition = structuredClone(packet);
  const [namedArtifact] = doubleDisposition.naming.artifacts;
  assert.ok(namedArtifact);
  namedArtifact.source = {
    ...namedArtifact.source,
    id: `source:${hash(canonical(retainedFile))}`,
    filename: "readme.md",
  };
  await refuse(doubleDisposition, "incomplete-classification");

  function bindChangedMembers(input: typeof packet) {
    input.source.members = sortMembers(input.source.members);
    input.source.manifestSha256 = hash(canonical(input.source.members));
    return {
      source: hash(canonical(input.source)),
      destination: destinationSha256,
    };
  }
  const fixedSlotDirectory = structuredClone(packet);
  fixedSlotDirectory.source.members = fixedSlotDirectory.source.members.filter(
    ({ pathHex: path }) => path !== controlFile.pathHex,
  );
  fixedSlotDirectory.source.members.push(directory("AGENTS.md"));
  fixedSlotDirectory.retain.shift();
  await refuse(
    fixedSlotDirectory,
    "invalid-retention",
    bindChangedMembers(fixedSlotDirectory),
  );

  const reservedDirectoryFile = structuredClone(packet);
  const fixedParent = { ...retainedFile, pathHex: pathHex("docs") };
  reservedDirectoryFile.source.members.push(fixedParent);
  reservedDirectoryFile.retain.push({
    pathHex: fixedParent.pathHex,
    reason: "unchanged-material",
    evidence: ["preserve a lookalike"],
  });
  await refuse(
    reservedDirectoryFile,
    "invalid-retention",
    bindChangedMembers(reservedDirectoryFile),
  );

  for (const wrongKind of [
    [{ kind: "file", path: "00 Module Admin" }],
    [{ kind: "file", path: ".agents" }],
    [
      { kind: "directory", path: ".academic-os" },
      { kind: "file", path: ".academic-os/module-records" },
    ],
    [
      { kind: "directory", path: ".academic-os" },
      { kind: "file", path: ".academic-os/retired-yaml" },
    ],
    [
      { kind: "directory", path: "docs" },
      { kind: "file", path: "docs/adr" },
    ],
  ] satisfies (typeof packet.destination.occupiedPaths)[]) {
    const malformedDestination = structuredClone(packet);
    malformedDestination.destination.occupiedPaths = wrongKind;
    malformedDestination.naming.occupiedPaths = wrongKind;
    await refuse(malformedDestination, "invalid-retention", {
      source: sourceSha256,
      destination: hash(canonical(malformedDestination.destination)),
    });
  }

  const undecodableDirectory = structuredClone(packet);
  undecodableDirectory.source.members.push({
    kind: "directory",
    pathHex: "ff",
  });
  await refuse(
    undecodableDirectory,
    "invalid-retention",
    bindChangedMembers(undecodableDirectory),
  );

  const namedCollision = structuredClone(packet);
  const target =
    "10 Learning Materials/10 Lecture Materials/MH2100_Lecture_01_Synthetic_Clean.pdf";
  const retainedTarget = {
    ...retainedFile,
    pathHex: pathHex(target),
  };
  namedCollision.source.members.push(
    directory("10 Learning Materials"),
    directory("10 Learning Materials/10 Lecture Materials"),
    retainedTarget,
  );
  namedCollision.retain.push({
    pathHex: retainedTarget.pathHex,
    reason: "unchanged-material",
    evidence: ["preserve the same relative path"],
  });
  await refuse(
    namedCollision,
    "unresolved-naming",
    bindChangedMembers(namedCollision),
  );

  const alias = structuredClone(packet);
  alias.source.members.push(directory("notes／display"));
  await refuse(alias, "invalid-retention", bindChangedMembers(alias));
  assert.deepEqual(await readdir(destinationRoot), []);
  assert.deepEqual(await readdir(join(sourceRoot, "empty")), []);
  for (const file of [
    controlFile,
    definition,
    privateRecord,
    retainedFile,
    artifactFile,
  ]) {
    const path = Buffer.from(file.pathHex, "hex").toString("utf8");
    assert.equal(hash(await readFile(join(sourceRoot, path))), file.byteSha256);
  }
});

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
  naming.targetContractVersion = 9;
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
