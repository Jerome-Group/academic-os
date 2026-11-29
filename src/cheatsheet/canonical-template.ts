import { canonicalTemplateAssets } from "./canonical-assets.js";
import type { CheatsheetConstraints } from "./types.js";

export const canonicalTemplateIdentity = {
  id: "academic-os-cheatsheet/1",
  sha256: canonicalTemplateAssets.sha256,
} as const;

const contentSlot = "{{CONTENT}}";
const marker = "ACADEMIC-OS-CANONICAL-TEMPLATE";
const sample = String.raw`\SheetSetup{title={Module assessment cheatsheet}}
\Topic{Replace with the source topic}
\NamedDefinition{1}{lookup term}{Replace with the complete definition.}
\NamedResult{theorem}{Thm.}{2}{Recognizable name}{Replace with hypotheses and conclusion.}
\Proof{State the hypotheses. Use a \KeyTerm{decisive step} and justify the conclusion.}
\Worked{Q1}{Method choice}{Replace with the complete question.}{Identify the \KeyTerm{method cue}, carry out the reasoning and check the result.}`;

export function canonicalCheatsheetTemplate(
  mode: NonNullable<CheatsheetConstraints["mode"]>,
): string {
  return canonicalTemplateAssets["mathematics-cheatsheet-authoring"]
    .replace("{{LOCK}}", canonicalTemplateIdentity.sha256)
    .replaceAll("{{MODE}}", mode)
    .replace("{{LOGO}}", () =>
      canonicalTemplateAssets["chatgpt-logo"].trimEnd(),
    )
    .replace("{{PREAMBLE}}", () =>
      canonicalTemplateAssets["mathematics-cheatsheet-preamble"].trimEnd(),
    );
}

export function renderCanonicalCheatsheetTemplate(
  mode: NonNullable<CheatsheetConstraints["mode"]>,
): string {
  return canonicalCheatsheetTemplate(mode).replace(contentSlot, () => sample);
}

export function assertCanonicalCheatsheetTemplate(input: {
  source: string;
  constraints: CheatsheetConstraints;
  required?: boolean;
}): "canonical" | "legacy" {
  if (!input.source.includes(marker)) {
    if (input.required)
      throw new Error(
        "Canonical cheatsheet template required; start with cheatsheet-tool template.",
      );
    return "legacy";
  }
  const mode = input.constraints.mode;
  if (mode === undefined)
    throw new Error("Canonical cheatsheet template requires constraints.mode.");
  const [prefix, suffix] = canonicalCheatsheetTemplate(mode).split(contentSlot);
  if (
    prefix === undefined ||
    suffix === undefined ||
    !input.source.startsWith(prefix) ||
    !input.source.endsWith(suffix)
  )
    throw new Error(
      "Canonical cheatsheet template bytes differ from the installed lock or declared mode.",
    );
  const body = input.source.slice(prefix.length, -suffix.length);
  const code = body.replace(/(?<!\\)%[^\n]*/gu, "");
  if (
    /\\(?:documentclass|usepackage|RequirePackage|input|include|def|gdef|edef|xdef|let|futurelet|newcommand|renewcommand|providecommand|newenvironment|renewenvironment|Declare\w*|catcode|csname|geometry|newgeometry|fontsize|fontfamily|fontseries|fontshape|selectfont|setlength|addtolength|AtBeginDocument|AtEndDocument|AddToHook|font|baselineskip|linespread|hsize|vsize|textwidth|textheight|paperwidth|paperheight|columnsep|endinput)\b/u.test(
      code,
    ) ||
    /\\(?:Sheet(?!Setup\b|MapItem\b|PageRef\b)\w+|ChatGPTLogo\w*)/u.test(code)
  )
    throw new Error(
      "Canonical cheatsheet content changes layout or definitions; use the fixed semantic interface.",
    );
  if (
    /\\(?:begin|end)\s*\{(?:document|CheatSheet)\}/u.test(code) ||
    body.includes("ACADEMIC-OS-")
  )
    throw new Error(
      "Canonical content must stay inside its single document envelope.",
    );
  if (
    input.constraints.columns !== (mode === "dense" ? 4 : 2) ||
    input.constraints.bodyPt.preferred !== (mode === "dense" ? 4 : 8) ||
    input.constraints.bodyPt.floor !== (mode === "dense" ? 4 : 8) ||
    input.constraints.color !== "color"
  )
    throw new Error(
      "Canonical cheatsheet constraints differ from the fixed layout profile.",
    );
  return "canonical";
}
