import { artifactHomes } from "./artifact-homes.js";

export const moduleAgentMetadataDirectory = ".agents";

export const universalStructurePaths = [
  ["00 Module Admin", "directory"],
  ["00 Module Admin/00 Module Profile.md", "file"],
  ["00 Module Admin/10 Module Definition.yaml", "file"],
  ["00 Module Admin/20 Curation Register.jsonl", "file"],
  ["00 Module Admin/30 Task Register.yaml", "file"],
  ["00 Module Admin/40 Source Map.yaml", "file"],
  ["00 Module Admin/50 Textbook Register.yaml", "file"],
  ["10 Learning Materials", "directory"],
  [artifactHomes.lecture, "directory"],
  ["10 Learning Materials/20 Textbook Chapters", "directory"],
  [artifactHomes["personal-note"], "directory"],
  [artifactHomes.tutorial, "directory"],
  ["30 Assessments", "directory"],
  [artifactHomes.midterm, "directory"],
  [artifactHomes.final, "directory"],
  ["40 Projects and Labs", "directory"],
  ["70 Learning", "directory"],
  [artifactHomes.resource, "directory"],
  ["90 Resources/00 Unclassified", "directory"],
  [".scratch", "directory"],
  ["NTULearn", "directory"],
  ["AGENTS.md", "file"],
  ["docs", "directory"],
  ["docs/00 Structure and Naming.md", "file"],
  ["docs/10 Curation Procedure.md", "file"],
  ["docs/20 Teaching Procedure.md", "file"],
  ["docs/30 Textbook Procedure.md", "file"],
  ["docs/40 Cheatsheet Procedure.md", "file"],
] as const satisfies ReadonlyArray<readonly [string, "directory" | "file"]>;
