// What the mount writes into a folder by itself, rather than anything the Owner put there. Finder
// leaves a `.DS_Store` in any directory it displays and whatever set a folder's custom icon writes
// its `Icon\r` back, so a rule that reached them would fail on a folder nobody had done anything
// wrong to — and no delete would settle it, because the writer puts them back. Deleting an `Icon\r`
// is worse than futile: it is a rendered folder icon, so the delete takes the icon away too.
// Neither reaches Drive: the API inventory never sees them, so this is the mounted reader's alone.
//
// Only a file is ever one of these. `.scratch` is a dot-name the contract requires, so a directory
// stays in the inventory whatever it is called, and an `Icon\r` carrying bytes is content someone
// put there under a name Finder happens to use.
const FINDER_ICON_FILENAME = "Icon\r";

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
