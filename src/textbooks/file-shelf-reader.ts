import type { Dirent } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { join } from "node:path";
import {
  FINDER_ICON_FILENAME,
  isFinderIconMountArtifact,
} from "../contract/mount-artifacts.js";

import { OperationalError } from "../operational-error.js";
import { SHELF_INDEX_FILENAME } from "./file-shelf-index-store.js";
import { observeShelfFile } from "./shelf-file-observation.js";
import type { ShelfReader } from "./types.js";

export type ShelfListingVersion = 1 | 2;
export const CURRENT_SHELF_LISTING_VERSION = 2;

export function createFileShelfReader(
  shelfRoot: string,
  listingVersion: ShelfListingVersion = CURRENT_SHELF_LISTING_VERSION,
): ShelfReader {
  return {
    listBooks: async () => await listShelfRoot(shelfRoot, listingVersion),
    checksum: async (file) => {
      const observed = await observeShelfFile(shelfRoot, file);
      if (observed === null) throw new Error(`Shelf book missing: ${file}.`);
      return observed.sha256;
    },
  };
}

async function listShelfRoot(
  shelfRoot: string,
  listingVersion: ShelfListingVersion,
): Promise<string[]> {
  let entries: Dirent[];
  try {
    entries = await readdir(shelfRoot, { withFileTypes: true });
  } catch {
    throw new OperationalError(
      "missing-target",
      `The Textbook shelf cannot be listed: ${shelfRoot}.`,
    );
  }
  const files: string[] = [];
  for (const entry of entries) {
    const { name } = entry;
    if (
      entry.isDirectory() ||
      name.startsWith(".") ||
      name === SHELF_INDEX_FILENAME
    )
      continue;
    const observed =
      entry.isFile() && name === FINDER_ICON_FILENAME
        ? await lstat(join(shelfRoot, name))
        : entry;
    if (!observed.isFile())
      throw new Error(`Nonordinary Shelf entry: ${name}.`);
    if (
      "size" in observed &&
      isFinderIconMountArtifact({
        name,
        isFile: true,
        size: listingVersion === 1 ? 0 : observed.size,
      })
    )
      continue;
    files.push(name);
  }
  return files.sort();
}
