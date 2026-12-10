import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { stringify } from "yaml";
import {
  type ResearchProjectContract,
  researchProjectContract,
} from "../conformance/research-project-contract.js";
import { researchProjectStructureForFormat } from "../conformance/research-project-control-paths.js";
import { readStrictJson } from "../controls/strict-json.js";
import { OperationalError } from "../operational-error.js";
import { researchProjectUniversalStructure } from "./research-project-structure.js";
import {
  destinationPath,
  isSeedSourceTemplate,
  seedSourceTemplatePath,
} from "./seed-source-template-path.js";

const dataTemplates = new Map(
  [
    "10 Project Definition",
    "20 Source Register",
    "30 Task Register",
    "40 Research Map",
    "50 Deliverable Register",
  ].map((name) => [
    `00 Project Admin/${name}.template.json`,
    `00 Project Admin/${name}.json`,
  ]),
);

const templateRoot = new URL(
  "../../../seed-templates/research-project/",
  import.meta.url,
);

export async function loadResearchProjectContract(): Promise<ResearchProjectContract> {
  const root = fileURLToPath(templateRoot);
  let sourcePaths: string[];
  try {
    sourcePaths = (
      await readdir(root, { recursive: true, withFileTypes: true })
    )
      .filter((entry) => entry.isFile())
      .map((entry) =>
        relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"),
      )
      .filter(isSeedSourceTemplate)
      .sort();
  } catch {
    throw new OperationalError(
      "operational-failure",
      "Research seed-source templates cannot be read: seed-templates/research-project/.",
    );
  }
  const destinations = sourcePaths.map(
    (path) => dataTemplates.get(path) ?? destinationPath(path),
  );
  if (new Set(destinations).size !== destinations.length) {
    throw new OperationalError(
      "operational-failure",
      "Research seed-source templates have duplicate destinations.",
    );
  }
  const seedFiles = Object.fromEntries<string>(
    await Promise.all(
      sourcePaths.map(
        async (path) =>
          [
            dataTemplates.get(path) ?? destinationPath(path),
            await readTemplate(root, path),
          ] as const,
      ),
    ),
  );
  const requiredFiles = researchProjectUniversalStructure
    .filter(([, kind]) => kind === "file")
    .map(([path]) => path);
  const missing = requiredFiles.filter((path) => seedFiles[path] === undefined);
  const expected = new Set<string>(requiredFiles);
  const unexpected = Object.keys(seedFiles).filter(
    (path) => !expected.has(path),
  );
  if (missing.length > 0 || unexpected.length > 0) {
    const details = [
      ...(missing.length === 0
        ? []
        : [
            `missing ${missing
              .map(
                (path) =>
                  [...dataTemplates].find(
                    ([, destination]) => destination === path,
                  )?.[0] ?? seedSourceTemplatePath(path),
              )
              .join(", ")}`,
          ]),
      ...(unexpected.length === 0
        ? []
        : [`unrecognized ${unexpected.join(", ")}`]),
    ].join("; ");
    throw new OperationalError(
      "operational-failure",
      `Research seed-source template set is incomplete: ${details}.`,
    );
  }
  const legacySeedFiles: Record<string, string> = Object.fromEntries(
    Object.entries(seedFiles).map(([path, body]) => {
      const legacyPath =
        researchProjectStructureForFormat(
          [[path, "file"]],
          "legacy-yaml",
        )[0]?.[0] ?? path;
      return [
        legacyPath,
        path.endsWith(".json")
          ? stringify(JSON.parse(body), { indent: 2, lineWidth: 0 })
          : body,
      ];
    }),
  );
  const legacyRoot = fileURLToPath(
    new URL("../../../seed-templates/research-project-v3/", import.meta.url),
  );
  for (const path of [
    "00 Project Admin/10 Project Definition.template.json",
    "AGENTS.template.md",
    "docs/00 Structure and Naming.template.md",
    "docs/10 Sources and Provenance.template.md",
    "docs/30 Deliverables Procedure.template.md",
  ]) {
    const body = await readTemplate(legacyRoot, path);
    const destination = dataTemplates.get(path) ?? destinationPath(path);
    const legacyPath =
      researchProjectStructureForFormat(
        [[destination, "file"]],
        "legacy-yaml",
      )[0]?.[0] ?? destination;
    legacySeedFiles[legacyPath] = path.endsWith(".json")
      ? stringify(JSON.parse(body), { indent: 2, lineWidth: 0 })
      : body;
  }
  return researchProjectContract(seedFiles, legacySeedFiles);
}

async function readTemplate(root: string, path: string): Promise<string> {
  const bytes = await readFile(join(root, path));
  if (!dataTemplates.has(path)) return bytes.toString("utf8");
  const parsed = readStrictJson(bytes, path);
  if (parsed.kind === "invalid") {
    throw new OperationalError(
      "operational-failure",
      `Research seed-source template requires strict JSON: ${path}.`,
    );
  }
  return `${JSON.stringify(parsed.value, null, 2)}\n`;
}
