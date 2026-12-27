import {
  type ResearchProjectControls,
  researchProjectControlPaths,
} from "../conformance/research-project-control-paths.js";
import { isMeetingNotePath } from "../conformance/research-project-controls/meeting-paths.js";
import { researchProjectSharedControlPaths } from "../contract/research-project-structure.js";
import { OperationalError } from "../operational-error.js";
import { readOptionalControl } from "./read-optional-control.js";
import {
  readResearchProjectAuthority,
  readResearchProjectControl,
} from "./research-project-authority.js";

const sharedControlPaths = new Set<string>(researchProjectSharedControlPaths);

export async function readResearchProjectControls(
  projectRoot: string,
  inventoryPaths: readonly string[] = [],
  checkMaterialized = true,
): Promise<ResearchProjectControls> {
  const authority = await readResearchProjectAuthority(
    projectRoot,
    checkMaterialized,
  );
  const sharedControls = await readControls(
    projectRoot,
    researchProjectSharedControlPaths,
    checkMaterialized,
  );
  const entries = await Promise.all(
    Object.entries(researchProjectControlPaths).map(
      async ([name, relativePath]) => {
        const contents =
          name === "definition"
            ? authority.definitionSource
            : sharedControlPaths.has(relativePath)
              ? sharedControls[relativePath]
              : await readResearchProjectControl(
                  projectRoot,
                  relativePath,
                  checkMaterialized,
                );
        return contents === undefined ? undefined : [name, contents];
      },
    ),
  );
  const controls = Object.fromEntries(
    entries.filter((entry) => entry !== undefined),
  ) as ResearchProjectControls;
  const meetingNotes = await readControls(
    projectRoot,
    inventoryPaths.filter(isMeetingNotePath).sort(),
    checkMaterialized,
  );
  const closing = await readResearchProjectAuthority(
    projectRoot,
    checkMaterialized,
  );
  if (closing.definitionSha256 !== authority.definitionSha256) {
    throw new OperationalError(
      "operational-failure",
      "Research Definition authority changed while controls were read.",
    );
  }
  return { ...controls, meetingNotes, sharedControls };
}

async function readControls(
  projectRoot: string,
  paths: readonly string[],
  checkMaterialized: boolean,
): Promise<Record<string, string>> {
  const controls: Record<string, string> = {};
  for (const path of paths) {
    const contents = await readOptionalControl(
      projectRoot,
      path,
      checkMaterialized,
    );
    if (contents !== undefined) controls[path] = contents;
  }
  return controls;
}
