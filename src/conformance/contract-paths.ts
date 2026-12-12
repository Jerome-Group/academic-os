import { posix } from "node:path";

import { artifactHomes } from "../contract/artifact-homes.js";

import { learningWorkspacePaths } from "../contract/learning-workspace.js";
import { universalStructurePaths } from "../contract/universal-structure.js";
import { isGovernedControlHome, moduleControlPaths } from "./control-paths.js";

export const controlPaths = new Map<string, string>(
  Object.values<string>(moduleControlPaths)
    .filter(isGovernedControlHome)
    .sort()
    .map((path) => [posix.basename(path), path]),
);

export const fixedPaths = new Map(
  [...universalStructurePaths, ...learningWorkspacePaths].map(([path]) => [
    path.toLowerCase(),
    path,
  ]),
);

export const assessmentHomes = new Set<string>([
  artifactHomes.quiz,
  artifactHomes.test,
  artifactHomes.midterm,
  artifactHomes.final,
  artifactHomes.assignment,
]);

export const curatedRoots = [
  "10 Learning Materials",
  "20 Tutorials",
  "30 Assessments",
  "40 Projects and Labs",
  "90 Resources",
];
