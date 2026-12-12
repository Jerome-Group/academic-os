// Importer positions change on sync. Only these paths keep a stable meaning.
const importerLandmarks = new Set([
  "",
  "Course.md",
  "Last synced.md",
  "Announcements",
  "Announcements/",
]);

export function citesImporterInterior(
  citation: string,
  importerRoots: readonly string[],
): boolean {
  const separator = citation.indexOf("/");
  if (separator === -1) return false;
  const root = citation.slice(0, separator);
  if (!importerRoots.includes(root)) return false;
  return !importerLandmarks.has(citation.slice(separator + 1));
}
