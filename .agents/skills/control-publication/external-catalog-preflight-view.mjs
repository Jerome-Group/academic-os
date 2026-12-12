export const title = "Check an installed release and an empty catalog";

export function state(v) {
  if (v.phase === "release") return "Check release and backing";
  if (v.phase === "native-catalog")
    return v.pinnedCatalog ? "Check pinned catalog" : "Empty catalog replaced";
  return v.phase === "observed"
    ? "Pinned catalog observed"
    : "Refused without writes";
}

export function step(action, _from, to) {
  if (action === "CheckReleaseAndBacking")
    return to.trusted
      ? "Release and backing match"
      : "Release or backing differs";
  if (action === "ReplaceWithEmptyCatalog")
    return "Another empty catalog takes its place";
  if (action === "CheckCatalogAndExclusions")
    return to.pinnedCatalog
      ? "Catalog identity matches"
      : "Catalog identity differs";
  return null;
}
