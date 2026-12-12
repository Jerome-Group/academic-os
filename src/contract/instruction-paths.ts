export const historicalContextPath = "CONTEXT.md";
export const retiredInstructionFiles = [
  "AGENTS.override.md",
  "CLAUDE.md",
  historicalContextPath,
];
export const retiredInstructionDirectory = "docs/adr";

const retiredPaths = new Set(
  [...retiredInstructionFiles, retiredInstructionDirectory].map((path) =>
    path.toLowerCase(),
  ),
);

export function retiredInstructions(entries: readonly { path: string }[]) {
  return entries
    .map(({ path }) => path)
    .filter((path) => retiredPaths.has(path.toLowerCase()))
    .sort();
}
