import type { SeedOperation } from "./types.js";

export function unresolvedSeedPlaceholders(
  operations: SeedOperation[],
): string[] {
  return operations.flatMap(({ path, contents }) =>
    contents !== undefined &&
    /\{\{[^}\\]+\}\}|<[^>\n]*(?:TODO|PLACEHOLDER|official URL)[^>\n]*>/iu.test(
      contents,
    )
      ? [`Unresolved placeholder in ${path}.`]
      : [],
  );
}
