import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
const options = new Map();
for (let i = 0; i < args.length; i += 2) {
  const key = args[i],
    value = args[i + 1];
  if (
    ![
      "--fixture-anchor",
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
      "--output",
      "--headers",
    ].includes(key) ||
    value === undefined ||
    options.has(key)
  ) {
    throw new Error(
      "Expected a known native build option with an absolute path.",
    );
  }
  if (!isAbsolute(value)) throw new Error(`${key} requires an absolute path.`);
  options.set(key, value);
}
if (process.platform !== "darwin") {
  process.stdout.write(
    "Native publication unavailable on this platform. TypeScript checks remain supported.\n",
  );
  process.exit(0);
}
const fixture = options.get("--fixture-anchor");
if (fixture !== undefined) {
  const stat = lstatSync(fixture);
  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid() ||
    (stat.mode & 0o7777) !== 0o700 ||
    realpathSync(fixture) !== fixture ||
    !options.has("--output")
  ) {
    throw new Error(
      "Fixture compilation requires a canonical owned 0700 directory and explicit --output.",
    );
  }
}
const headers =
  options.get("--headers") ??
  resolve(dirname(realpathSync(process.execPath)), "../include/node");
if (!lstatSync(join(headers, "node_api.h")).isFile())
  throw new Error("Stable Node N-API headers unavailable.");
const output =
  options.get("--output") ??
  join(root, "dist/src/controls-publication/native/publication-native.node");
const outputRelative = relative(join(root, "dist"), output);
if (
  fixture !== undefined &&
  outputRelative !== ".." &&
  !outputRelative.startsWith(`..${sep}`) &&
  !isAbsolute(outputRelative)
) {
  throw new Error(
    "Fixture addons must stay outside the production dist directory.",
  );
}
const source = join(root, "src/controls-publication/native");
const flags = [
  "clang++",
  "-std=c++17",
  "-O2",
  "-Wall",
  "-Wextra",
  "-Werror",
  "-Wno-deprecated-declarations",
  "-shared",
  "-undefined",
  "dynamic_lookup",
  "-DNAPI_VERSION=8",
  `-I${headers}`,
  "-framework",
  "CoreFoundation",
];
const catalogDefinitions = [];

function catalogStringLiteral(value) {
  const bytes = Buffer.from(value, "utf8");
  const literals = [];
  for (let offset = 0; offset < bytes.length; offset += 1024) {
    let literal = '"';
    for (const byte of bytes.subarray(offset, offset + 1024)) {
      literal +=
        byte >= 32 && byte < 127 && byte !== 34 && byte !== 63 && byte !== 92
          ? String.fromCharCode(byte)
          : "\\" + byte.toString(8).padStart(3, "0");
    }
    literals.push(literal + '"');
  }
  return literals.join(" ") || '""';
}
if (fixture !== undefined) {
  flags.push(`-DAOS_PUBLICATION_FIXTURE_ANCHOR=${JSON.stringify(fixture)}`);
  flags.push(
    `-DAOS_PUBLICATION_FIXTURE_SYNC_HOME=${JSON.stringify(join(dirname(fixture), "account"))}`,
  );
}
const selectedCatalogRoles = [
  ["empty", "--catalog-probe-enrollment"],
  ["bootstrap-plan", "--catalog-bootstrap-plan-enrollment"],
  ["bootstrap", "--catalog-bootstrap-enrollment"],
  ["policy-plan", "--catalog-policy-plan-enrollment"],
  ["policy", "--catalog-policy-enrollment"],
  ["acquisition-plan", "--catalog-acquisition-plan-enrollment"],
  ["acquisition", "--catalog-acquisition-enrollment"],
  ["genesis", "--catalog-genesis-enrollment"],
  ["named-placement", "--catalog-named-placement-enrollment"],
  ["publication", "--catalog-publication-enrollment"],
  ["verification", "--catalog-verification-enrollment"],
].filter(([, option]) => options.has(option));
if (selectedCatalogRoles.length > 1)
  throw new Error("Choose one distinct external catalog role.");
const [catalogRole, enrollmentOption] = selectedCatalogRoles[0] ?? [];
const catalogEnrollment = options.get(enrollmentOption);
const bootstrap = catalogRole === "bootstrap";
const acquisitionWriter = catalogRole === "acquisition";
const acquisitionRole = catalogRole === "acquisition-plan" || acquisitionWriter;
const genesis = catalogRole === "genesis";
let generatedReleaseIdentity;
const namedRole = catalogRole === "named-placement";
const maximumEnrolledNamedInputBytes = 4 * 1024 * 1024;
const maximumEnrolledNamedLeafBytes = 1024 * 1024 * 1024;
const maximumEnrolledNamedGroupBytes = 4 * maximumEnrolledNamedLeafBytes;
const publication = catalogRole === "publication";
const verification = catalogRole === "verification";
const completedNativePrefix =
  genesis || namedRole || publication || verification;
const maximumEnrolledNativeLedgerBytes = 32 * 1024 * 1024;
const scopeKey = namedRole ? "namedPlacement" : catalogRole;
const policy =
  catalogRole === "policy" ||
  catalogRole === "policy-plan" ||
  acquisitionRole ||
  completedNativePrefix;
const policyWriter = catalogRole === "policy";
const needsLock = bootstrap || catalogRole === "bootstrap-plan" || policy;
if (catalogEnrollment !== undefined) {
  if (
    fixture !== undefined ||
    !options.has("--output") ||
    realpathSync.native(catalogEnrollment) !== catalogEnrollment
  )
    throw new Error(
      "Catalog enrollment requires a separate production build and explicit output.",
    );
  const fd = openSync(
    catalogEnrollment,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  let enrollment;
  try {
    const stat = fstatSync(fd);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid() ||
      (stat.mode & 0o7777) !== 0o600 ||
      stat.size > (namedRole ? maximumEnrolledNamedInputBytes : 8192)
    )
      throw new Error(
        "Catalog enrollment input must be an ordinary private file.",
      );
    const bytes = Buffer.alloc(stat.size);
    if (readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length)
      throw new Error("Incomplete catalog enrollment input.");
    const after = fstatSync(fd);
    const named = lstatSync(catalogEnrollment);
    if (
      [after, named].some((entry) =>
        ["ino", "dev", "size", "mtimeMs", "ctimeMs"].some(
          (key) => entry[key] !== stat[key],
        ),
      )
    )
      throw new Error("Catalog enrollment input changed while reading.");
    const { readStrictJson } = await import(
      "../dist/src/controls/strict-json.js"
    );
    const parsed = readStrictJson(bytes, "external catalog enrollment");
    if (parsed.kind !== "read")
      throw new Error("Invalid strict catalog enrollment bytes.");
    enrollment = parsed.value;
  } finally {
    closeSync(fd);
  }
  const paths = ["runtime", "catalog", "mount", "backingMount", "image"];
  const identifiers = ["account", "host", "volume", "backingVolume"];
  const seals = bootstrap || policy ? ["starterSha256", "metadataSha256"] : [];
  if (policyWriter)
    seals.push("registrationSeal", "registrationDigest", "slotSeal");
  if (acquisitionWriter) seals.push("sourceRepresentationSeal");
  if (acquisitionRole)
    seals.push(
      "registrationDigest",
      "policyGenerationSha256",
      "policyLedgerSha256",
    );
  if (completedNativePrefix)
    seals.push(
      "registrationDigest",
      "policyGenerationSha256",
      "nativeLedgerSha256",
    );
  if (
    typeof enrollment !== "object" ||
    enrollment === null ||
    Object.keys(enrollment).length !==
      paths.length +
        identifiers.length +
        1 +
        seals.length +
        (policy ? 2 : 0) +
        (acquisitionRole ? 2 : 0) +
        (completedNativePrefix ? 4 : 0) ||
    seals.some(
      (key) =>
        typeof enrollment[key] !== "string" ||
        !/^[a-f0-9]{64}$/u.test(enrollment[key]),
    ) ||
    (policy &&
      (!Number.isSafeInteger(enrollment.starterBytes) ||
        enrollment.starterBytes < 1 ||
        enrollment.starterBytes > 256 * 1024 ||
        !enrollment.recipe ||
        typeof enrollment.recipe !== "object")) ||
    (acquisitionRole &&
      (!Number.isSafeInteger(enrollment.policyLedgerBytes) ||
        enrollment.policyLedgerBytes <= enrollment.starterBytes ||
        enrollment.policyLedgerBytes > 256 * 1024 ||
        !Number.isSafeInteger(enrollment.namespaceInitialLinks) ||
        enrollment.namespaceInitialLinks < 1)) ||
    (completedNativePrefix &&
      (!Number.isSafeInteger(enrollment.nativeLedgerBytes) ||
        enrollment.nativeLedgerBytes <= enrollment.starterBytes ||
        enrollment.nativeLedgerBytes > maximumEnrolledNativeLedgerBytes ||
        !Number.isSafeInteger(enrollment.nativeLedgerEvents) ||
        enrollment.nativeLedgerEvents < 1 ||
        enrollment.nativeLedgerEvents > enrollment.nativeLedgerBytes ||
        !Number.isSafeInteger(enrollment.namespaceInitialLinks) ||
        enrollment.namespaceInitialLinks < 1 ||
        !enrollment[scopeKey] ||
        typeof enrollment[scopeKey] !== "object")) ||
    enrollment.version !== 1 ||
    paths.some(
      (key) =>
        typeof enrollment[key] !== "string" ||
        !/^\/[a-zA-Z0-9_. /-]+$/u.test(enrollment[key]) ||
        enrollment[key].length > 1024 ||
        realpathSync.native(enrollment[key]) !== enrollment[key],
    ) ||
    identifiers.some(
      (key) =>
        typeof enrollment[key] !== "string" ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(enrollment[key]),
    )
  )
    throw new Error("Invalid fixed external catalog enrollment.");
  const checkout = realpathSync.native(root);
  const catalogRoots = [enrollment.catalog, enrollment.runtime];
  const overlaps = (left, right) =>
    left === right ||
    left.startsWith(right + sep) ||
    right.startsWith(left + sep);
  if (
    output !== join(enrollment.runtime, "native", "publication-native.node") ||
    catalogRoots.some(
      (path) =>
        !path.startsWith(enrollment.mount + sep) || overlaps(path, checkout),
    ) ||
    overlaps(enrollment.catalog, enrollment.runtime) ||
    [checkout, ...catalogRoots].some(
      (path) =>
        catalogEnrollment === path || catalogEnrollment.startsWith(path + sep),
    )
  )
    throw new Error(
      "Catalog enrollment requires separated installation, catalog and input roots.",
    );
  const catalog = lstatSync(enrollment.catalog, { bigint: true });
  const runtime = lstatSync(enrollment.runtime, { bigint: true });
  const mount = lstatSync(enrollment.mount, { bigint: true });
  const backing = lstatSync(enrollment.backingMount, { bigint: true });
  const image = lstatSync(enrollment.image, { bigint: true });
  if (
    [catalog, runtime].some(
      (entry) =>
        !entry.isDirectory() ||
        entry.uid !== BigInt(process.getuid()) ||
        (entry.mode & 0o7777n) !== 0o700n ||
        entry.dev !== mount.dev,
    ) ||
    !enrollment.image.startsWith(`${enrollment.backingMount}/`) ||
    image.dev !== backing.dev ||
    mount.dev === backing.dev
  )
    throw new Error(
      "Catalog, runtime or disk-image backing identity is invalid.",
    );
  let sqliteLibrary;
  let sqlite;
  if (needsLock) {
    const executable = realpathSync(process.execPath);
    const libraries = spawnSync("/usr/bin/otool", ["-L", executable], {
      encoding: "utf8",
      timeout: 10_000,
    });
    const dependencies =
      libraries.stdout?.split("\n").flatMap((line) => {
        const match =
          /^\s*(\/[^\s]+\/libsqlite3(?:\.[0-9]+)?\.dylib) \(compatibility version/u.exec(
            line,
          );
        return match ? [match[1]] : [];
      }) ?? [];
    if (libraries.status !== 0 || dependencies.length !== 1)
      throw new Error("The installer requires the shared SQLite used by Node.");
    sqliteLibrary = realpathSync(dependencies[0]);
    const sqliteHeaders = join(dirname(dirname(dependencies[0])), "include");
    if (!lstatSync(join(sqliteHeaders, "sqlite3.h")).isFile())
      throw new Error("The linked SQLite headers are unavailable.");
    const actual = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        "import {DatabaseSync} from 'node:sqlite'; const d=new DatabaseSync(':memory:'); process.stdout.write(d.prepare('select sqlite_source_id() as id').get().id); d.close();",
      ],
      { encoding: "utf8", timeout: 10_000 },
    );
    if (
      actual.status !== 0 ||
      !/^[0-9a-f :-]+$/u.test(actual.stdout) ||
      actual.stdout.length > 140
    )
      throw new Error("Unable to attest installed SQLite identity.");
    sqlite = {
      source: actual.stdout,
      executable,
      library: sqliteLibrary,
      librarySha256: createHash("sha256")
        .update(readFileSync(sqliteLibrary))
        .digest("hex"),
    };
    flags.push(
      "-DAOS_PUBLICATION_CATALOG_LOCK",
      `-I${sqliteHeaders}`,
      sqliteLibrary,
    );
  }
  const compiled = {
    ...enrollment,
    imageInode: image.ino.toString(),
    imageBirthNs: image.birthtimeNs.toString(),
    role: catalogRole,
    ...(sqlite ? { sqlite } : {}),
  };
  if (verification) {
    const subject = enrollment.verification;
    const sha = (value) =>
      typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
    const binding = (value) =>
      value &&
      Object.keys(value).length === 2 &&
      sha(value.byteSha256) &&
      Number.isSafeInteger(value.byteLength) &&
      value.byteLength > 0 &&
      value.byteLength <= 8_388_608;
    const parent = subject.evidenceParent;
    if (
      Object.keys(subject).length !== 8 ||
      typeof subject.candidateId !== "string" ||
      !/^candidate-[a-f0-9]{64}$/u.test(subject.candidateId) ||
      !sha(subject.destinationAdmissionSha256) ||
      !sha(subject.destinationRootClaimSha256) ||
      !sha(subject.headSha256) ||
      !binding(subject.receipt) ||
      !binding(subject.manifest) ||
      !binding(subject.runtimeRelease) ||
      typeof parent !== "string" ||
      !parent.startsWith(enrollment.mount + sep) ||
      realpathSync(parent) !== parent ||
      [enrollment.catalog, enrollment.runtime].some(
        (root) =>
          parent === root ||
          parent.startsWith(root + sep) ||
          root.startsWith(parent + sep),
      )
    )
      throw new Error("Invalid held verification scope.");
    const stat = lstatSync(parent, { bigint: true });
    if (
      !stat.isDirectory() ||
      stat.dev !== mount.dev ||
      stat.uid !== runtime.uid ||
      (stat.mode & 0o7777n) !== 0o700n
    )
      throw new Error("Verification evidence parent is not separately owned.");
    compiled.verification = {
      ...subject,
      evidence: {
        parent,
        device: stat.dev.toString(),
        inode: stat.ino.toString(),
      },
    };
    flags.push("-DAOS_PUBLICATION_CATALOG_VERIFICATION");
  }
  const pins = {
    ENROLLMENT: JSON.stringify(compiled),
    RUNTIME: enrollment.runtime,
    RUNTIME_INODE: runtime.ino.toString(),
    RUNTIME_BIRTH: runtime.birthtimeNs.toString(),
    PATH: enrollment.catalog,
    MOUNT: enrollment.mount,
    VOLUME: enrollment.volume,
    INODE: catalog.ino.toString(),
    BIRTH: catalog.birthtimeNs.toString(),
    ACCOUNT: enrollment.account,
    HOST: enrollment.host,
  };
  if (verification) {
    const { validateHostRegistrationInput } = await import(
      "../dist/src/controls-publication/schema.js"
    );
    const { locator } = await import(
      "../dist/src/controls-publication/host-deployment-inputs.js"
    );
    const registration = enrollment.recipe.registration;
    if (
      !validateHostRegistrationInput(registration) ||
      registration.configurations.length !== 1
    )
      throw new Error(
        "Verification requires the fixed enrolled deployment configuration.",
      );
    const [configuration] = registration.configurations;
    locator(configuration);
    pins.VERIFICATION_DEPLOYMENT_LOCATOR = configuration;
  }
  if (needsLock) {
    const gatePath = join(enrollment.catalog, "journal-ownership");
    const journal = join(
      enrollment.catalog,
      "academic-os-control-publication.jsonl",
    );
    const name = `${createHash("sha256").update(journal).digest("hex")}.sqlite`;
    const sidecarPath = join(gatePath, name);
    const gate = lstatSync(gatePath, { bigint: true });
    const sidecar = lstatSync(sidecarPath, { bigint: true });
    if (
      realpathSync(gatePath) !== gatePath ||
      !gate.isDirectory() ||
      !sidecar.isFile() ||
      gate.uid !== BigInt(process.getuid()) ||
      sidecar.uid !== gate.uid ||
      gate.dev !== catalog.dev ||
      sidecar.dev !== gate.dev ||
      (gate.mode & 0o7777n) !== 0o700n ||
      (sidecar.mode & 0o7777n) !== 0o600n ||
      sidecar.nlink !== 1n ||
      sidecar.size !== 0n
    )
      throw new Error(
        "Gate enrollment requires an existing private empty journal sidecar.",
      );
    flags.push("-DAOS_PUBLICATION_CATALOG_GATE");
    Object.assign(pins, {
      GATE_INODE: gate.ino.toString(),
      GATE_BIRTH: gate.birthtimeNs.toString(),
      SIDECAR_INODE: sidecar.ino.toString(),
      SIDECAR_BIRTH: sidecar.birthtimeNs.toString(),
    });
  }
  if (needsLock) {
    const ledger = lstatSync(
      join(enrollment.catalog, "academic-os-control-publication.jsonl"),
      { bigint: true },
    );
    const namespace = lstatSync(
      join(enrollment.catalog, "academic-os-control-publication"),
      { bigint: true },
    );
    if (
      !ledger.isFile() ||
      !namespace.isDirectory() ||
      ledger.uid !== catalog.uid ||
      namespace.uid !== catalog.uid ||
      ledger.dev !== catalog.dev ||
      namespace.dev !== catalog.dev ||
      (ledger.mode & 0o7777n) !== 0o600n ||
      (namespace.mode & 0o7777n) !== 0o700n ||
      ledger.nlink !== 1n ||
      ledger.size !==
        BigInt(
          completedNativePrefix
            ? enrollment.nativeLedgerBytes
            : acquisitionRole
              ? enrollment.policyLedgerBytes
              : policy
                ? enrollment.starterBytes
                : 0,
        ) ||
      (!acquisitionRole &&
        !completedNativePrefix &&
        readdirSync(join(enrollment.catalog, "academic-os-control-publication"))
          .length)
    )
      throw new Error(
        "Enrollment requires the pinned starter length and an empty private namespace.",
      );
    flags.push("-DAOS_PUBLICATION_CATALOG_BOOTSTRAP");
    Object.assign(pins, {
      LEDGER_INODE: ledger.ino.toString(),
      LEDGER_BIRTH: ledger.birthtimeNs.toString(),
      NAMESPACE_INODE: namespace.ino.toString(),
      NAMESPACE_BIRTH: namespace.birthtimeNs.toString(),
      ...(policy && {
        POLICY_NAMESPACE_INITIAL_LINKS:
          acquisitionRole || completedNativePrefix
            ? String(enrollment.namespaceInitialLinks)
            : namespace.nlink.toString(),
      }),
      ...(!bootstrap
        ? {}
        : {
            STARTER_SHA256: enrollment.starterSha256,
            STARTER_METADATA_SHA256: enrollment.metadataSha256,
          }),
    });
  }
  if (policy) {
    flags.push("-DAOS_PUBLICATION_CATALOG_POLICY");
    if (policyWriter) flags.push("-DAOS_PUBLICATION_CATALOG_POLICY_ACTIVE");
    Object.assign(pins, {
      STARTER_METADATA_SHA256: enrollment.metadataSha256,
      POLICY_STARTER: enrollment.starterSha256,
    });
    flags.push(
      `-DAOS_PUBLICATION_CATALOG_POLICY_STARTER_BYTES=${enrollment.starterBytes}`,
    );
  }
  if (acquisitionRole) {
    const slots = enrollment.recipe.acquisition?.slots;
    const decode = (value) => {
      if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value))
        throw new Error("Invalid fixed source locator.");
      const path = Buffer.from(value, "base64").toString("utf8");
      if (
        Buffer.from(path).toString("base64") !== value ||
        path.length > 1024 ||
        !/^\/[a-zA-Z0-9_. /-]+$/u.test(path) ||
        realpathSync(path) !== path
      )
        throw new Error("Invalid fixed source locator.");
      return path;
    };
    if (!Array.isArray(slots) || slots.length !== 1)
      throw new Error("Native acquisition requires one fixed source slot.");
    flags.push("-DAOS_PUBLICATION_CATALOG_ACQUISITION_PLAN");
    if (acquisitionWriter)
      flags.push("-DAOS_PUBLICATION_CATALOG_ACQUISITION_WRITE");
    flags.push(
      `-DAOS_PUBLICATION_CATALOG_POLICY_LEDGER_BYTES=${enrollment.policyLedgerBytes}`,
    );
    Object.assign(pins, {
      POLICY_LEDGER: enrollment.policyLedgerSha256,
      ACQUISITION_ENCLOSURE: decode(slots[0].enclosureLocatorBase64),
      ACQUISITION_SNAPSHOT: decode(slots[0].snapshotLocatorBase64),
    });
  }
  if (sqlite) {
    Object.assign(pins, {
      SQLITE_SOURCE: sqlite.source,
      SQLITE_LIBRARY: sqlite.library,
    });
  }
  if (completedNativePrefix) {
    flags.push(
      `-DAOS_PUBLICATION_CATALOG_NATIVE_LEDGER_BYTES=${enrollment.nativeLedgerBytes}`,
      `-DAOS_PUBLICATION_CATALOG_NATIVE_LEDGER_EVENTS=${enrollment.nativeLedgerEvents}`,
    );
    pins.NATIVE_LEDGER = enrollment.nativeLedgerSha256;
  }
  if (publication) {
    const { validateHostRegistrationInput } = await import(
      "../dist/src/controls-publication/schema.js"
    );
    const { locator } = await import(
      "../dist/src/controls-publication/host-deployment-inputs.js"
    );
    const registration = enrollment.recipe.registration;
    if (
      !validateHostRegistrationInput(registration) ||
      registration.configurations.length !== 1
    )
      throw new Error(
        "Publication requires the fixed enrolled deployment configuration.",
      );
    const [configuration] = registration.configurations;
    locator(configuration);
    pins.PUBLICATION_DEPLOYMENT_LOCATOR = configuration;
    const recipe = enrollment.publication;
    const {
      candidateId,
      requestId,
      bundlePath,
      bundleByteLength,
      bundleSha256,
    } = recipe;
    if (
      !/^candidate-[a-f0-9]{64}$/u.test(candidateId) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/u.test(requestId) ||
      !/^[a-f0-9]{64}$/u.test(bundleSha256) ||
      !Number.isSafeInteger(bundleByteLength) ||
      bundleByteLength < 1 ||
      bundleByteLength > 2 * 1024 * 1024 ||
      typeof bundlePath !== "string" ||
      realpathSync(bundlePath) !== bundlePath
    )
      throw new Error("Invalid fixed V4 publication input.");
    const bundleInfo = lstatSync(bundlePath, { bigint: true });
    if (
      !bundleInfo.isFile() ||
      bundleInfo.uid !== catalog.uid ||
      bundleInfo.dev !== catalog.dev ||
      bundleInfo.nlink !== 1n ||
      (bundleInfo.mode & 0o7777n) !== 0o600n ||
      bundleInfo.size !== BigInt(bundleByteLength)
    )
      throw new Error(
        "Publication bundle requires private same-volume custody.",
      );
    const fd = openSync(
      bundlePath,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    let bundle;
    try {
      const a = fstatSync(fd, { bigint: true });
      if (a.ino !== bundleInfo.ino || a.birthtimeNs !== bundleInfo.birthtimeNs)
        throw new Error("Publication bundle was replaced.");
      const bytes = Buffer.alloc(bundleByteLength);
      if (
        readSync(fd, bytes, 0, bytes.length, 0) !== bytes.length ||
        createHash("sha256").update(bytes).digest("hex") !== bundleSha256
      )
        throw new Error("Publication bundle differs from the fixed recipe.");
      const b = fstatSync(fd, { bigint: true });
      if (
        b.size !== a.size ||
        b.mtimeNs !== a.mtimeNs ||
        b.ctimeNs !== a.ctimeNs
      )
        throw new Error("Publication bundle changed during installation.");
      const { parseBytes, validateBundle } = await import(
        "../dist/src/controls-publication/schema.js"
      );
      bundle = parseBytes(bytes, validateBundle);
    } finally {
      closeSync(fd);
    }
    if (
      bundle.schemaVersion !== 4 ||
      !Array.isArray(recipe.namedArtifactPlacements) ||
      JSON.stringify(bundle.namedArtifactPlacements) !==
        JSON.stringify(recipe.namedArtifactPlacements)
    )
      throw new Error(
        "Publication requires the exact enrolled V4 settlements.",
      );
    const candidatePath = join(
      enrollment.catalog,
      "academic-os-control-publication",
      "candidates",
      candidateId,
    );
    const candidate = lstatSync(candidatePath, { bigint: true });
    if (
      realpathSync(candidatePath) !== candidatePath ||
      !candidate.isDirectory() ||
      candidate.uid !== catalog.uid ||
      candidate.dev !== catalog.dev ||
      (candidate.mode & 0o7777n) !== 0o700n
    )
      throw new Error("Publication requires the exact private candidate root.");
    const controlPaths = [
      ...bundle.controls.map((control) => control.file),
      "generation.json",
    ];
    const retain = new Set(
      bundle.dependencies.map((dependency) => dependency.bytes.byteSha256),
    );
    if (bundle.nativeRetainedEvidence)
      retain.add(bundle.nativeRetainedEvidence.bytes.byteSha256);
    if (
      controlPaths.length > 64 ||
      retain.size > 32 ||
      controlPaths.some((path) =>
        path
          .split("/")
          .some(
            (part) =>
              !part ||
              part === "." ||
              part === ".." ||
              !/^[a-zA-Z0-9_. -]{1,128}$/u.test(part),
          ),
      )
    )
      throw new Error(
        "Publication effect closure exceeds its enrolled profile.",
      );
    const compiledPaths = controlPaths.map(
      (p) =>
        `{${p
          .split("/")
          .map((x) => JSON.stringify(x))
          .join(",")}}`,
    );
    const compiledRetained = [...retain].map((h) => JSON.stringify(h));
    flags.push(
      "-DAOS_PUBLICATION_CATALOG_PUBLICATION",
      `-DAOS_PUBLICATION_CATALOG_PUBLICATION_CONTROL_PATHS={${compiledPaths.join(",")}}`,
      `-DAOS_PUBLICATION_CATALOG_PUBLICATION_RETAINED={${compiledRetained.join(",")}}`,
    );
    Object.assign(pins, {
      PUBLICATION_CANDIDATE: candidateId,
      PUBLICATION_CANDIDATE_INODE: candidate.ino.toString(),
      PUBLICATION_CANDIDATE_BIRTH: candidate.birthtimeNs.toString(),
    });
    compiled.publication = {
      ...recipe,
      bundleInode: bundleInfo.ino.toString(),
      bundleBirthtimeNs: bundleInfo.birthtimeNs.toString(),
    };
    pins.ENROLLMENT = JSON.stringify(compiled);
  }
  if (namedRole) {
    const { validateHostRegistrationInput } = await import(
      "../dist/src/controls-publication/schema.js"
    );
    const { locator } = await import(
      "../dist/src/controls-publication/host-deployment-inputs.js"
    );
    const registration = enrollment.recipe.registration;
    if (
      !validateHostRegistrationInput(registration) ||
      registration.configurations.length !== 1
    )
      throw new Error(
        "Named placement requires the fixed enrolled deployment configuration.",
      );
    const [configuration] = registration.configurations;
    locator(configuration);
    pins.NAMED_DEPLOYMENT_LOCATOR = configuration;
    const { collisionKey } = await import("../dist/src/naming/unicode.js");
    const { isSafeNativePathComponent } = await import(
      "../dist/src/naming/destinations.js"
    );
    const { destinationCandidateId, sourceCandidateId, groups } =
      enrollment.namedPlacement;
    if (
      !/^candidate-[a-f0-9]{64}$/u.test(destinationCandidateId) ||
      !/^native-[a-f0-9]{64}$/u.test(sourceCandidateId) ||
      !Array.isArray(groups) ||
      groups.length < 1 ||
      groups.length > 6
    )
      throw new Error("Invalid enrolled named placement scope.");
    const namespace = join(
      enrollment.catalog,
      "academic-os-control-publication",
    );
    const pinsForDirectory = (path) => {
      const member = lstatSync(path, { bigint: true });
      if (
        realpathSync(path) !== path ||
        !member.isDirectory() ||
        member.uid !== catalog.uid ||
        member.dev !== catalog.dev ||
        (member.mode & 0o7777n) !== 0o700n
      )
        throw new Error(
          "Named placement requires exact private source and destination roots.",
        );
      return member;
    };
    const destination = pinsForDirectory(
      join(namespace, "candidates", destinationCandidateId),
    );
    const source = pinsForDirectory(
      join(namespace, "native-sources", sourceCandidateId, "payload"),
    );
    function pinRoleInput(path, directory) {
      const value = lstatSync(path, { bigint: true });
      if (
        realpathSync(path) !== path ||
        (directory
          ? !value.isDirectory()
          : !value.isFile() || value.nlink !== 1n) ||
        value.uid !== catalog.uid ||
        value.dev !== catalog.dev ||
        (value.mode & 0o7777n) !== (directory ? 0o700n : 0o600n)
      )
        throw new Error(
          "Named placement installer inputs must be private same-volume objects.",
        );
      return {
        inode: value.ino.toString(),
        birthtimeNs: value.birthtimeNs.toString(),
      };
    }
    const recipe = enrollment.namedPlacement;
    compiled.namedPlacement = {
      ...recipe,
      templatePhysical: pinRoleInput(recipe.templatePath, false),
      templateAcceptancePhysical: pinRoleInput(
        recipe.templateAcceptancePath,
        false,
      ),
      approvalDirectoryPhysical: pinRoleInput(recipe.approvalDirectory, true),
    };
    pins.ENROLLMENT = JSON.stringify(compiled);
    const uidScope = new Set();
    const topScope = new Set();
    function requirePath(path) {
      if (
        !Array.isArray(path) ||
        path.length < 1 ||
        path.length > 5 ||
        path.join("/").length > 1024 ||
        path.some(
          (part) =>
            typeof part !== "string" || !isSafeNativePathComponent(part),
        )
      )
        throw new Error("Invalid fixed named placement path.");
      return `{${path.map(catalogStringLiteral).join(",")}}`;
    }
    function requirePairedValue(value) {
      if (
        !value ||
        typeof value !== "object" ||
        Object.keys(value).length !== 3 ||
        value.kind !== "quarantine-and-last-use" ||
        !value.quarantine ||
        typeof value.quarantine !== "object" ||
        Object.keys(value.quarantine).length !== 2 ||
        !Number.isSafeInteger(value.quarantine.byteLength) ||
        value.quarantine.byteLength < 1 ||
        value.quarantine.byteLength > 4096 ||
        typeof value.quarantine.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/u.test(value.quarantine.sha256) ||
        !value.lastUse ||
        typeof value.lastUse !== "object" ||
        Object.keys(value.lastUse).length !== 2 ||
        value.lastUse.byteLength !== 16 ||
        typeof value.lastUse.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/u.test(value.lastUse.sha256)
      )
        throw new Error("Invalid fixed paired source metadata.");
      return (
        "PairedNamedPlacementAttributes{" +
        "{" +
        value.quarantine.byteLength +
        "," +
        JSON.stringify(value.quarantine.sha256) +
        "}," +
        "{16," +
        JSON.stringify(value.lastUse.sha256) +
        "}}"
      );
    }
    const compiledGroups = groups.map(({ requestId, members, subtree }) => {
      if (
        !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/u.test(requestId) ||
        uidScope.has(requestId) ||
        typeof subtree !== "boolean" ||
        !Array.isArray(members) ||
        members.length < 1 ||
        members.length > 1024
      )
        throw new Error("Invalid fixed named placement group.");
      uidScope.add(requestId);
      const leaves = new Set();
      const top = members[0]?.destinationPath?.[0];
      let groupBytes = 0;
      let pairedCount = 0;
      const compiled = members.map(
        ({
          destinationPath,
          sourcePath,
          byteLength,
          byteSha256,
          pairedMetadata,
        }) => {
          const destinationBinding = requirePath(destinationPath);
          const sourceBinding = requirePath(sourcePath);
          const folded = collisionKey(destinationPath.join("/"));
          if (
            destinationPath[0] !== top ||
            leaves.has(folded) ||
            (destinationPath.length === 1 &&
              (!subtree || members.length !== 1)) ||
            !Number.isSafeInteger(byteLength) ||
            byteLength < 0 ||
            byteLength > maximumEnrolledNamedLeafBytes ||
            !/^[a-f0-9]{64}$/u.test(byteSha256)
          )
            throw new Error(
              "Named placement group contains an unsupported member.",
            );
          groupBytes += byteLength;
          if (groupBytes > maximumEnrolledNamedGroupBytes)
            throw new Error("Named placement group exceeds its byte budget.");
          leaves.add(folded);
          if (pairedMetadata !== undefined && (!subtree || ++pairedCount !== 1))
            throw new Error(
              "Named placement requires a single paired subtree member.",
            );
          const paired =
            pairedMetadata === undefined
              ? "std::nullopt"
              : requirePairedValue(pairedMetadata);
          return `{${destinationBinding},${sourceBinding},${byteLength},${JSON.stringify(byteSha256)},${paired}}`;
        },
      );
      const topKey = collisionKey(top);
      if (topScope.has(topKey))
        throw new Error("Named placement group roots overlap.");
      topScope.add(topKey);
      return `{${catalogStringLiteral(requestId)},${catalogStringLiteral(top)},{${compiled.join(",")}}}`;
    });
    flags.push("-DAOS_PUBLICATION_CATALOG_NAMED_PLACEMENT");
    catalogDefinitions.push(
      `#define AOS_PUBLICATION_CATALOG_NAMED_GROUPS {${compiledGroups.join(",")}}`,
    );
    Object.assign(pins, {
      NAMED_CANDIDATE: destinationCandidateId,
      NAMED_CANDIDATE_INODE: destination.ino.toString(),
      NAMED_CANDIDATE_BIRTH: destination.birthtimeNs.toString(),
      NAMED_SOURCE: sourceCandidateId,
      NAMED_SOURCE_INODE: source.ino.toString(),
      NAMED_SOURCE_BIRTH: source.birthtimeNs.toString(),
    });
  }
  if (genesis) {
    const input = enrollment.genesis;
    const { canonicalBase64, encodePublication } = await import(
      "../dist/src/controls-publication/codec.js"
    );
    const { candidateBinding } = await import(
      "../dist/src/controls-publication/candidate.js"
    );
    const { decodeIdentity } = await import(
      "../dist/src/controls-publication/bundle.js"
    );
    const { validateCreateInput, validateHostRegistrationInput } = await import(
      "../dist/src/controls-publication/schema.js"
    );
    const { locator } = await import(
      "../dist/src/controls-publication/host-deployment-inputs.js"
    );
    const registration = enrollment.recipe.registration;
    if (
      !validateHostRegistrationInput(registration) ||
      registration.configurations.length !== 1 ||
      Object.keys(input).length !== 5 ||
      typeof input.identityBase64 !== "string" ||
      !canonicalBase64(input.identityBase64) ||
      !validateCreateInput({
        requestId: input.requestId,
        identityBytesBase64: input.identityBase64,
      }) ||
      !/^native-[a-f0-9]{64}$/u.test(input.sourceCandidateId) ||
      !/^[a-f0-9]{64}$/u.test(input.sourceAdmissionSha256) ||
      !/^[a-f0-9]{64}$/u.test(input.sourceReceiptSha256)
    )
      throw new Error("Invalid fixed generated candidate enrollment.");
    const [configuration] = registration.configurations;
    locator(configuration);
    const identityBytes = Buffer.from(input.identityBase64, "base64");
    decodeIdentity(identityBytes);
    const sentinel = "!".repeat(64);
    const template = Buffer.from(
      encodePublication(
        candidateBinding({
          requestId: input.requestId,
          identityBytes,
          releaseDigest: sentinel,
        }),
      ),
    ).toString();
    const pieces = template.split(sentinel);
    if (pieces.length !== 2)
      throw new Error("Invalid generated candidate binding.");
    if (readdirSync(enrollment.runtime).length !== 0)
      throw new Error("Genesis enrollment requires an empty installation.");
    const manifestFd = openSync(
      join(enrollment.runtime, "release.json"),
      constants.O_WRONLY |
        constants.O_CREAT |
        constants.O_EXCL |
        constants.O_NOFOLLOW,
      0o600,
    );
    let manifest;
    try {
      manifest = fstatSync(manifestFd, { bigint: true });
      const installed = lstatSync(enrollment.runtime, { bigint: true });
      if (
        !manifest.isFile() ||
        manifest.uid !== catalog.uid ||
        manifest.dev !== catalog.dev ||
        manifest.nlink !== 1n ||
        (manifest.mode & 0o7777n) !== 0o600n ||
        manifest.size !== 0n ||
        installed.ino !== runtime.ino ||
        installed.birthtimeNs !== runtime.birthtimeNs ||
        installed.dev !== runtime.dev
      )
        throw new Error("Genesis installer release custody differs.");
    } finally {
      closeSync(manifestFd);
    }
    generatedReleaseIdentity = {
      device: manifest.dev.toString(),
      inode: manifest.ino.toString(),
      birthNs: manifest.birthtimeNs.toString(),
    };
    flags.push("-DAOS_PUBLICATION_CATALOG_GENESIS");
    Object.assign(pins, {
      GENESIS_BINDING_PREFIX: pieces[0],
      GENESIS_DEPLOYMENT_LOCATOR: configuration,
      GENESIS_BINDING_SUFFIX: pieces[1],
      GENESIS_RELEASE_INODE: manifest.ino.toString(),
      GENESIS_RELEASE_BIRTH: manifest.birthtimeNs.toString(),
    });
  }
  flags.push(
    "-DAOS_PUBLICATION_CATALOG_PROBE",
    `-DAOS_PUBLICATION_CATALOG_UID=${process.getuid()}`,
  );
  for (const [key, value] of Object.entries(pins)) {
    const name = `AOS_PUBLICATION_CATALOG_${key}`;
    if (namedRole && key === "ENROLLMENT") {
      catalogDefinitions.push(`#define ${name} ${catalogStringLiteral(value)}`);
    } else {
      flags.push(`-D${name}=${JSON.stringify(value)}`);
    }
  }
}
mkdirSync(dirname(output), { recursive: true, mode: 0o700 });
if (realpathSync(dirname(output)) !== dirname(output))
  throw new Error("Native output parent must be canonical.");
try {
  const existing = lstatSync(output);
  if (!existing.isFile() || existing.nlink !== 1)
    throw new Error("Native output must be an ordinary unshared file.");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
    throw error;
}
const scanTemporary = mkdtempSync(join(tmpdir(), "academic-os-native-core-"));
try {
  if (catalogDefinitions.length > 0) {
    const catalogHeader = join(scanTemporary, "catalog-enrollment.h");
    writeFileSync(catalogHeader, catalogDefinitions.join("\n") + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    flags.push("-include", catalogHeader);
  }
  const scanObject = join(scanTemporary, "scan-core.o");
  const scanBuild = spawnSync(
    "xcrun",
    [
      "clang",
      "-std=c11",
      "-O2",
      "-Wall",
      "-Wextra",
      "-Werror",
      "-Wno-deprecated-declarations",
      "-c",
      join(root, "src/migration/native-inventory/native/scan-core.c"),
      "-o",
      scanObject,
    ],
    { cwd: root, encoding: "utf8", timeout: 120000 },
  );
  if (scanBuild.status !== 0)
    throw new Error(
      scanBuild.error?.message ??
        scanBuild.stderr ??
        "Shared scan core build failed.",
    );
  flags.push(
    scanObject,
    ...[
      "filesystem.cc",
      "external-enrollment.cc",
      "exclusions.cc",
      "source.cc",
      "payload.cc",
      "binding.cc",
      ...(needsLock ? ["catalog-lock.cc"] : []),
      ...(publication ? ["publication-enrollment.cc"] : []),
    ].map((name) => join(source, name)),
    "-o",
    output,
  );
  const result = spawnSync("xcrun", flags, {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
  });
  if (result.status !== 0)
    throw new Error(
      result.error?.message ?? result.stderr ?? "Native build failed.",
    );
} finally {
  rmSync(scanTemporary, { recursive: true, force: true });
}
process.stdout.write(
  `${generatedReleaseIdentity ? JSON.stringify({ output, generatedReleaseIdentity }) : output}\n`,
);
