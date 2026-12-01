import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type {
  InstalledReleaseAnchor,
  ReleasePacket,
} from "../controls/generated/module-verification-1.js";
import { safeRelativePath } from "../controls/safe-relative-path.js";
import {
  type Binding,
  binding,
  bytes,
  immutable,
  malformed,
  parseVerification,
  readJson,
  requireBinding,
  sameBinding,
  valueBinding,
  VerificationFailure,
} from "./packets.js";

function requireResourcePaths(resources: readonly { path: string }[]) {
  const paths = resources.map(({ path }) => path);
  if (paths.some((path) => !safeRelativePath(path)))
    malformed("Invalid relative release resource path.");
  if (new Set(paths).size !== paths.length)
    malformed("Duplicate release resource path.");
}

export function releaseAnchor(packet: ReleasePacket): InstalledReleaseAnchor {
  for (const resources of [packet.sources, packet.schemas, packet.templates])
    requireResourcePaths(resources);
  for (const recipe of packet.toolRecipes) {
    if (recipe.kind === "latex-portable/1")
      requireResourcePaths([recipe.distributionManifest]);
    if (recipe.kind === "lean4/1") requireResourcePaths(recipe.imports);
  }
  return {
    protocol: "installed-module-verification-release/1",
    release: valueBinding(packet),
    runner: {
      byteLength: packet.runner.byteLength,
      byteSha256: packet.runner.byteSha256,
    },
    runtimeDescriptor: {
      byteLength: packet.runtimeDescriptor.byteLength,
      byteSha256: packet.runtimeDescriptor.byteSha256,
    },
    sources: valueBinding(packet.sources),
    schemas: valueBinding(packet.schemas),
    templates: valueBinding(packet.templates),
    toolRecipes: valueBinding(packet.toolRecipes),
  };
}
export class InstalledVerificationReleaseOwner {
  private constructor(
    readonly packet: ReleasePacket,
    readonly anchor: InstalledReleaseAnchor,
  ) {
    immutable(packet);
    immutable(anchor);
  }
  static loadFixed(): InstalledVerificationReleaseOwner {
    const anchorUrl = new URL("./release/anchor.json", import.meta.url);
    const packageUrl = new URL("./release/package.json", import.meta.url);
    const anchor = parseVerification<InstalledReleaseAnchor>(
      readJson(readFileSync(anchorUrl)),
      "InstalledReleaseAnchor",
      false,
    );
    const packageBytes = readFileSync(packageUrl);
    const physical = binding(packageBytes);
    if (!sameBinding(anchor.release, physical))
      throw new VerificationFailure({
        kind: "untrusted-release",
        expected: anchor.release,
        observed: physical,
      });
    const packet = parseVerification<ReleasePacket>(
      readJson(packageBytes),
      "ReleasePacket",
      false,
    );
    const observed = releaseAnchor(packet);
    if (!sameBinding(anchor.release, observed.release))
      throw new VerificationFailure({
        kind: "untrusted-release",
        expected: anchor.release,
        observed: observed.release,
      });
    requireBinding(
      "installed-release-anchor",
      valueBinding(anchor),
      valueBinding(observed),
    );
    return new InstalledVerificationReleaseOwner(packet, anchor);
  }
}

export class VerificationRelease {
  private constructor(
    readonly packet: ReleasePacket,
    readonly anchor: InstalledReleaseAnchor,
  ) {
    immutable(packet);
    immutable(anchor);
  }
  static fromInstalledOwner(input: {
    owner: InstalledVerificationReleaseOwner;
  }): VerificationRelease {
    const { packet, anchor } = input.owner;
    for (const source of packet.sources) {
      if (source.identity.kind !== "git")
        malformed(
          "Private contract source identities cannot authorize a runtime.",
        );
      const content = bytes(source.content);
      const blob = createHash("sha1")
        .update(`blob ${content.byteLength}\0`)
        .update(content)
        .digest("hex");
      if (source.identity.gitBlob !== blob)
        malformed(`Source Git blob differs for ${source.path}.`);
    }
    const descriptor = readJson(bytes(packet.runtimeDescriptor));
    if (
      !descriptor ||
      typeof descriptor !== "object" ||
      !("protocol" in descriptor) ||
      descriptor.protocol !== "module-verification-runtime/1" ||
      !("executable" in descriptor) ||
      descriptor.executable !== true
    )
      malformed("A production executable runtime descriptor is required.");
    return new VerificationRelease(
      structuredClone(packet),
      structuredClone(anchor),
    );
  }
  get binding(): Binding {
    return this.anchor.release;
  }
  template(name: string): string {
    const file = this.packet.templates.find((value) => value.path === name);
    if (!file) malformed(`Missing trusted template ${name}.`);
    return new TextDecoder("utf-8", { fatal: true }).decode(
      bytes(file.content),
    );
  }
}
