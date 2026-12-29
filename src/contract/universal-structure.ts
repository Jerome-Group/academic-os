import { writtenControlPaths } from "../conformance/control-paths.js";
import { artifactHomes } from "./artifact-homes.js";
import { galleryStructure } from "./media-gallery.js";

export const moduleAgentMetadataDirectory = ".agents";
export const moduleSupportDirectory = ".support";

export const universalStructurePaths = [
  ["00 Module Admin", "directory"],
  [writtenControlPaths.profile, "file"],
  [writtenControlPaths.definition, "file"],
  [writtenControlPaths.curationRegister, "file"],
  [writtenControlPaths.taskRegister, "file"],
  [writtenControlPaths.sourceMap, "file"],
  [writtenControlPaths.textbookRegister, "file"],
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
  ...galleryStructure,
  [".scratch", "directory"],
  ["AGENTS.md", "file"],
  ["docs", "directory"],
  ["docs/00 Structure and Naming.md", "file"],
  ["docs/10 Curation Procedure.md", "file"],
  ["docs/20 Teaching Procedure.md", "file"],
  ["docs/30 Textbook Procedure.md", "file"],
  ["docs/40 Cheatsheet Procedure.md", "file"],
] as const satisfies ReadonlyArray<readonly [string, "directory" | "file"]>;
