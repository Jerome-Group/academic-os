import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import {
  chmod,
  copyFile,
  mkdir,
  open,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import { createRequire } from "node:module";
import { isAbsolute, join, resolve } from "node:path";
import { build } from "esbuild";
import { encodePublication } from "../dist/src/controls-publication/codec.js";
import { writeRuntimeIntegrity } from "./build-control-publication-integrity.mjs";

const [output, option, enrollment, ...extra] = process.argv.slice(2);
const catalogOptions = new Set([
  "--catalog-probe-enrollment",
  "--catalog-bootstrap-plan-enrollment",
  "--catalog-bootstrap-enrollment",
  "--catalog-policy-plan-enrollment",
  "--catalog-policy-enrollment",
  "--catalog-acquisition-plan-enrollment",
  "--catalog-acquisition-enrollment",
  "--catalog-genesis-enrollment",
  "--catalog-named-placement-enrollment",
  "--catalog-publication-enrollment",
  "--catalog-verification-enrollment",
]);
const verification = option === "--catalog-verification-enrollment";
if (
  !output ||
  !isAbsolute(output) ||
  extra.length ||
  (option !== undefined &&
    (!catalogOptions.has(option) || !enrollment || !isAbsolute(enrollment)))
)
  throw new Error(
    "Supply an absolute standalone output directory and optional external catalog installer role with an absolute private input.",
  );
if (enrollment !== undefined) {
  if (process.platform !== "darwin" || (await readdir(output)).length !== 0)
    throw new Error(
      "External catalog enrollment requires a new empty Darwin installation.",
    );
}
const manifest = JSON.parse(
  await readFile("dist/src/controls-publication/release.json", "utf8"),
);
for (const binding of manifest.sourceBindings) {
  if (
    createHash("sha256")
      .update(await readFile(binding.path))
      .digest("hex") !== binding.sha256
  )
    throw new Error(
      "Publication source differs from its built release. Run npm run build.",
    );
}
if (process.platform === "darwin") {
  const native = createRequire(import.meta.url)(
    resolve("dist/src/controls-publication/native/publication-native.node"),
  );
  if (
    native.nativeBoundaryVersion !== 1 ||
    native.buildKind !== "production" ||
    "externalCatalogEnrollment" in native
  )
    throw new Error(
      "Standalone packaging requires the production native artifact.",
    );
  if (
    createHash("sha256")
      .update(
        await readFile(
          "dist/src/controls-publication/native/publication-native.node",
        ),
      )
      .digest("hex") !== manifest.nativeDigest
  )
    throw new Error("Publication native artifact differs from its release.");
}
const nativeOutput = join(output, "native", "publication-native.node");
let releaseBytes;
let generatedReleaseIdentity;
let verificationSubject;
if (enrollment !== undefined) {
  const result = spawnSync(
    process.execPath,
    [
      "scripts/build-control-publication-native.mjs",
      option,
      enrollment,
      "--output",
      nativeOutput,
    ],
    { encoding: "utf8", timeout: 180_000 },
  );
  if (result.status !== 0)
    throw new Error(
      result.error?.message ??
        result.stderr ??
        "External catalog native compilation failed.",
    );
  if (option === "--catalog-genesis-enrollment") {
    const compiled = JSON.parse(result.stdout);
    if (compiled.output !== nativeOutput || !compiled.generatedReleaseIdentity)
      throw new Error("Genesis installation lacks its exact release custody.");
    generatedReleaseIdentity = compiled.generatedReleaseIdentity;
  }
  const native = createRequire(import.meta.url)(nativeOutput);
  if (
    native.buildKind !== "production" ||
    typeof native.externalCatalogEnrollment !== "string" ||
    (option === "--catalog-probe-enrollment"
      ? typeof native.probeExternalCatalog !== "function"
      : typeof native.observeExternalCatalogBootstrap !== "function" ||
        (typeof native.advanceExternalCatalogBootstrap === "function") !==
          (option === "--catalog-bootstrap-enrollment") ||
        (typeof native.beginExternalCatalogPolicyInterval === "function") !==
          (option === "--catalog-policy-enrollment") ||
        (typeof native.beginExternalCatalogAcquisitionInterval ===
          "function") !==
          (option === "--catalog-acquisition-enrollment") ||
        (typeof native.beginExternalCatalogGenesisInterval === "function") !==
          (option === "--catalog-genesis-enrollment") ||
        (typeof native.beginExternalCatalogNamedPlacementInterval ===
          "function") !==
          (option === "--catalog-named-placement-enrollment") ||
        (typeof native.beginExternalPublicationInterval === "function") !==
          (option === "--catalog-publication-enrollment") ||
        (typeof native.bindEnrolledPublicationPlan === "function") !==
          (option === "--catalog-publication-enrollment"))
  )
    throw new Error(
      "External catalog native bindings differ from the installer role.",
    );
  if (verification)
    verificationSubject = JSON.parse(
      native.externalCatalogEnrollment,
    ).verification;
  const enrolledManifest = {
    ...manifest,
    nativeDigest: createHash("sha256")
      .update(await readFile(nativeOutput))
      .digest("hex"),
  };
  releaseBytes =
    option === "--catalog-genesis-enrollment"
      ? encodePublication(enrolledManifest)
      : JSON.stringify(enrolledManifest);
} else {
  releaseBytes = await readFile("dist/src/controls-publication/release.json");
}
await mkdir(join(output, "native"), { recursive: true, mode: 0o700 });
await writeFile(join(output, "native/package.json"), '{"type":"module"}\n');
for (const [entryPoint, filename] of [
  ["src/controls-publication/standalone.ts", "publication.mjs"],
  ["src/controls-publication/host-deployment.ts", "host-deployment.mjs"],
])
  await build({
    entryPoints: [entryPoint],
    outfile: join(output, filename),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    sourcemap: false,
    legalComments: "inline",
    banner: {
      js: 'import { createRequire as publicationBundleCreateRequire } from "node:module"; const require = publicationBundleCreateRequire(import.meta.url);',
    },
    plugins: [
      {
        name: "publication-native-loader",
        setup(plugin) {
          plugin.onResolve({ filter: /\/native\/index\.js$/ }, (args) =>
            args.importer.includes("controls-publication")
              ? { path: "./native/index.js", external: true }
              : undefined,
          );
        },
      },
    ],
  });
for (const name of [
  "index.js",
  ...(process.platform === "darwin" && enrollment === undefined
    ? ["publication-native.node"]
    : []),
])
  await copyFile(
    resolve("dist/src/controls-publication/native", name),
    join(output, "native", name),
  );
const releasePath = join(output, "release.json");
if (generatedReleaseIdentity) {
  const file = await open(
    releasePath,
    constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const observed = await file.stat({ bigint: true });
    if (
      !observed.isFile() ||
      observed.uid !== BigInt(process.getuid()) ||
      observed.nlink !== 1n ||
      observed.size !== 0n ||
      (observed.mode & 0o7777n) !== 0o600n ||
      observed.dev.toString() !== generatedReleaseIdentity.device ||
      observed.ino.toString() !== generatedReleaseIdentity.inode ||
      observed.birthtimeNs.toString() !== generatedReleaseIdentity.birthNs
    )
      throw new Error(
        "Genesis release custody differs after native compilation.",
      );
    await file.writeFile(releaseBytes);
  } finally {
    await file.close();
  }
} else {
  await writeFile(releasePath, releaseBytes);
}
if (verification) {
  const directory = join(
    output,
    "native/verification/dist/src/module-verification",
  );
  for (const name of ["release", "run-retention"])
    await mkdir(join(directory, name), { recursive: true, mode: 0o700 });
  const release = "dist/src/module-verification/release";
  const packet = await readFile(join(release, "package.json"));
  const anchor = await readFile(join(release, "anchor.json"));
  const sha = createHash("sha256").update(packet).digest("hex");
  if (
    packet.byteLength !== verificationSubject.runtimeRelease.byteLength ||
    sha !== verificationSubject.runtimeRelease.byteSha256 ||
    JSON.parse(anchor).release.byteSha256 !== sha
  )
    throw new Error("Verification runtime differs from the installed role.");
  await writeFile(join(directory, "release/package.json"), packet, {
    mode: 0o600,
    flag: "wx",
  });
  await writeFile(join(directory, "release/anchor.json"), anchor, {
    mode: 0o600,
    flag: "wx",
  });
  await writeFile(
    join(directory, "run-retention/acquired-anchor.json"),
    encodePublication({
      protocol: "module-verification-run-owner/1",
      scope: "held-acquisition",
      ...verificationSubject.evidence,
      exclusionRoots: [output],
    }),
    { mode: 0o600, flag: "wx" },
  );
  await build({
    entryPoints: ["src/commands/module-verification-enrolled-entry.ts"],
    outfile: join(directory, "enrolled-entry.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node24",
    sourcemap: false,
    legalComments: "inline",
    banner: {
      js: 'import { createRequire as verificationBundleCreateRequire } from "node:module"; const require = verificationBundleCreateRequire(import.meta.url);',
    },
  });
}
await copyFile("package-lock.json", join(output, "package-lock.json"));
if (process.platform === "darwin") {
  for (const [source, target] of [
    ["scan.native", "inventory-scan.native"],
    ["scan.c", "inventory-scan.c"],
    ["scan-core.c", "inventory-scan-core.c"],
    ["scan-core.h", "inventory-scan-core.h"],
  ])
    await copyFile(
      join("dist/src/migration/native-inventory/native", source),
      join(output, "native", target),
    );
}
await writeRuntimeIntegrity(output, output);
await chmod(join(output, "publication.mjs"), 0o755);
await chmod(join(output, "host-deployment.mjs"), 0o755);
