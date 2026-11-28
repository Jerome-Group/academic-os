import { sha256Bytes } from "../checksum.js";
import type { InventoryEntry } from "../conformance/types.js";
import {
  standingCurationItems,
  walkedCurationItems,
} from "../curation/read-curation-register.js";
import type { CurationItem, CurationRegisterEvent } from "../curation/types.js";
import { unnumberedSourcePath } from "../curation/unnumbered-source-path.js";
import { observeControlFiles } from "../mounted/observe-module-controls.js";

const maximumCandidates = 100;
const maximumFileBytes = 8 * 1024 * 1024;
const maximumReadBytes = 32 * 1024 * 1024;

export function historicalCurationSources(input: {
  moduleRoot: string | undefined;
  roots: string[];
  events: readonly CurationRegisterEvent[];
}) {
  const bindings = new Map<string, CurationItem | null>();
  let remainingCandidates = maximumCandidates;
  let remainingBytes = maximumReadBytes;
  if (input.moduleRoot !== undefined) {
    for (const item of standingCurationItems(
      walkedCurationItems(input.events, input.roots),
    )) {
      const prefix = `${item.integration}/`;
      const location = item.unnumberedPath.startsWith(prefix)
        ? item.unnumberedPath
        : `${prefix}${item.unnumberedPath}`;
      bindings.set(location, bindings.has(location) ? null : item);
    }
  }
  return async (entry: InventoryEntry | undefined) => {
    if (input.moduleRoot === undefined || entry?.kind !== "file") return;
    const item = bindings.get(unnumberedSourcePath(entry.path));
    if (
      !item ||
      !entry.path.startsWith(`${item.integration}/`) ||
      item.checksum?.algorithm !== "sha256" ||
      item.standing.decision === "withdrawn" ||
      remainingCandidates === 0 ||
      remainingBytes < maximumFileBytes ||
      entry.size === undefined ||
      entry.size > maximumFileBytes
    )
      return;

    remainingCandidates--;
    const [file] = await observeControlFiles(input.moduleRoot, [entry.path]);
    remainingBytes -=
      file?.kind === "file" ? file.bytes.byteLength : maximumFileBytes;
    if (
      file?.kind === "file" &&
      file.bytes.byteLength === entry.size &&
      sha256Bytes(file.bytes) === item.checksum.value
    )
      return item;
  };
}
