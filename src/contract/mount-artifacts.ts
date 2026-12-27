// Finder can recreate this empty marker. Removing it also removes the folder icon.
export const FINDER_ICON_FILENAME = "Icon\r";

type MountEntry = {
  name: string;
  isFile: boolean;
  size?: number;
};

export function isFinderIconMountArtifact(entry: MountEntry): boolean {
  return (
    entry.isFile && entry.name === FINDER_ICON_FILENAME && entry.size === 0
  );
}

export function isMountArtifact(entry: MountEntry): boolean {
  return (
    (entry.isFile && entry.name.startsWith(".")) ||
    isFinderIconMountArtifact(entry)
  );
}
