import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { sha256 } from "../checksum.js";
import { moduleControlPaths } from "../conformance/control-paths.js";
import {
  renderResearchProjectTemplate,
  researchProjectControlPaths,
} from "../conformance/research-project-control-paths.js";
import { interpolateModuleCode } from "../contract/pinned-documents.js";
import { seedSourceTemplatePath } from "../contract/seed-source-template-path.js";
import type { RecordCursor } from "./request.js";

const moduleStock = {
  [moduleControlPaths.agents]:
    "c9eec991e0732feb6a70ed7ed4594a33941efe626362a1fb768a38404208f2d6",
  [moduleControlPaths.structureAndNaming]:
    "385a792b866f6cca5496965bcd7171764b604abbba245823384ee6b27813e31d",
  [moduleControlPaths.teachingProcedure]:
    "6dd5849a1727c7416910a3bc772fd22599b49e40495e83afc758dc4634a1d90e",
  [moduleControlPaths.teachingPreferences]:
    "924b8d71afdeb1d424c45583f54f7fc56564f3b0144a3457f218cab910d28342",
};

const researchStock = {
  [researchProjectControlPaths.agents]:
    "b34ef513f1f8ebfe55ddfc0ddef5f2847486d240f0698d6dd87f651bc83e44e1",
  [researchProjectControlPaths.structureAndNaming]:
    "8aa61977a139fe9c5579775dcb4822d520d1259a55caf84ba8a3a764a62de1b2",
  [researchProjectControlPaths.researchProcedure]:
    "8a7638695cf6b9790c0b91350d5d0e87b8c64e728938095848c53d7f1797a54b",
  "60 Templates/preferences.md":
    "8f3001f322ccc1637afacab10feb50b0ea41747655c74c770c6fee21b4cc83c9",
};

type Control = { path: string; text: string };

export async function stockStartControls(
  root: string,
  cursor: RecordCursor,
  controls: readonly (Control | undefined)[],
) {
  const research = "meeting" in cursor;
  const stock = research ? researchStock : moduleStock;
  const templateRoot = new URL("../../../seed-templates/", import.meta.url);
  const matched = await Promise.all(
    Object.entries(stock).map(async ([path, digest]) => {
      const mounted = controls.find((control) => control?.path === path);
      if (!mounted) return false;
      const relative = seedSourceTemplatePath(path);
      try {
        const template = await readFile(
          new URL(
            research ? join("research-project", relative) : relative,
            templateRoot,
          ),
          "utf8",
        );
        const render = research
          ? renderResearchProjectTemplate
          : interpolateModuleCode;
        return (
          sha256(template) === digest &&
          render(template, basename(root)) === mounted.text
        );
      } catch {
        return false;
      }
    }),
  );
  if (!matched.every(Boolean)) return undefined;

  const procedurePath = research
    ? researchProjectControlPaths.researchProcedure
    : moduleControlPaths.teachingProcedure;
  const headings = research
    ? [
        "## Practice boundaries",
        "## Meeting cycle",
        "## Session records",
        cursor.area === "10 Learning" ? "## Learning" : "## Exercises",
        "## Session closeout",
      ]
    : [
        "## Activity targets",
        ...(cursor.area === "40 Past Papers" ? ["## Past finals"] : []),
        "### 1. Resolve the activity and target",
        "### 2. Declare the write set",
        "### 4. Produce only the activity's artifacts",
        "### 5. Verify the result",
        "### 6. Record truthful evidence",
        "### 7. Close out",
      ];
  const filingPath = moduleControlPaths.structureAndNaming;
  const filingHeadings = research
    ? ["## Placement", "## Meeting layout", "## Names", "## LaTeX"]
    : [
        "## Naming a file",
        "## Placing a file",
        "## Moving and renaming",
        "## What always parks",
      ];
  const excerpts = new Map<string, string>();
  for (const [path, selectedHeadings] of [
    [procedurePath, headings],
    [filingPath, filingHeadings],
  ] as const) {
    const control = controls.find((entry) => entry?.path === path);
    if (!control) return undefined;
    const excerpt = selectSections(control.text, selectedHeadings);
    if (!excerpt) return undefined;
    excerpts.set(path, excerpt);
  }
  return excerpts;
}

function selectSections(text: string, headings: readonly string[]) {
  const sections = headings.map((heading) => {
    const marker = `\n${heading}\n`;
    const start = text.indexOf(marker);
    if (start === -1) return undefined;
    const next = new RegExp(`\\n#{2,${heading.indexOf(" ")}} `, "u");
    const body = text.slice(start + marker.length);
    const end = body.search(next);
    return `${heading}\n${end === -1 ? body : body.slice(0, end)}`.trimEnd();
  });
  if (sections.some((section) => !section)) return undefined;
  return sections.join("\n\n");
}
