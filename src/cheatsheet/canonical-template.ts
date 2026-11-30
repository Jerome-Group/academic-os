import { canonicalTemplateAssets } from "./canonical-assets.js";
import { assertCanonicalCheatsheetContent } from "./canonical-content.js";
import type { CheatsheetConstraints } from "./types.js";

export const canonicalTemplateIdentity = canonicalTemplateAssets.identity;

const contentSlot = "{{CONTENT}}";
const marker = "ACADEMIC-OS-CANONICAL-TEMPLATE";
const previousLock =
  "7b9ac3038a6e6cfcb91e20e493d11afb6e7411545f4871bafe52d1ee3799f05a";
const sample = String.raw`\SheetSetup{title={Module assessment cheatsheet}}
\Topic{Replace with the source topic}
\NamedDefinition{1}{lookup term}{Replace with the complete definition.}
\NamedResult{theorem}{Thm.}{2}{Recognizable name}{Replace with hypotheses and conclusion.}
\Proof{State the hypotheses. Use a \KeyTerm{decisive step} and justify the conclusion.}
\Worked{Q1}{Method choice}{Replace with the complete question.}{Identify the \KeyTerm{method cue}, carry out the reasoning and check the result.}`;

export function canonicalCheatsheetTemplate(
  mode: NonNullable<CheatsheetConstraints["mode"]>,
): string {
  return template(mode, canonicalTemplateIdentity.sha256);
}

function template(
  mode: NonNullable<CheatsheetConstraints["mode"]>,
  lock: string,
): string {
  const preamble =
    canonicalTemplateAssets["mathematics-cheatsheet-preamble"].trimEnd();
  const finals =
    canonicalTemplateAssets["mathematics-cheatsheet-finals"].trimEnd();
  return canonicalTemplateAssets["mathematics-cheatsheet-authoring"]
    .replace("{{LOCK}}", lock)
    .replaceAll("{{MODE}}", mode)
    .replace("{{LOGO}}", () =>
      canonicalTemplateAssets["chatgpt-logo"].trimEnd(),
    )
    .replace("{{PREAMBLE}}", () =>
      mode === "dense" && lock !== previousLock
        ? preamble + "\n" + finals
        : preamble,
    );
}

export function renderCanonicalCheatsheetTemplate(
  mode: NonNullable<CheatsheetConstraints["mode"]>,
): string {
  return canonicalCheatsheetTemplate(mode).replace(contentSlot, () =>
    mode === "dense"
      ? canonicalTemplateAssets[
          "mathematics-cheatsheet-finals-specimen"
        ].trimEnd()
      : sample,
  );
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
  const historical =
    !input.required && input.source.includes(marker + " " + previousLock + " ");
  const [prefix, suffix] = (
    historical
      ? template(mode, previousLock)
      : canonicalCheatsheetTemplate(mode)
  ).split(contentSlot);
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
  assertCanonicalCheatsheetContent(body, mode === "dense" && !historical);
  if (body.includes("ACADEMIC-OS-"))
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
  return historical ? "legacy" : "canonical";
}
