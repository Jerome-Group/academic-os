import { sha256 } from "../checksum.js";
import { canonicalTemplateAssets } from "./canonical-assets.js";
import { assertCanonicalCheatsheetContent } from "./canonical-content.js";
import type { CheatsheetConstraints } from "./types.js";

export const canonicalTemplateIdentity = canonicalTemplateAssets.identity;

const contentSlot = "{{CONTENT}}";
const marker = "ACADEMIC-OS-CANONICAL-TEMPLATE";
const contentStart = "\n% ACADEMIC-OS-CONTENT-BEGIN\n";
const contentEnd = "\n% ACADEMIC-OS-CONTENT-END\n";

// Hash the exact emitted prefix, content slot and suffix from each released
// commit. Historical checks are independent of today's generated assets.
const historicalEnvelopes = [
  {
    // 4a7dabe43062db21fd8d1ad3b6a5e894b272fdc0
    id: "academic-os-cheatsheet/1",
    sha256: "7b9ac3038a6e6cfcb91e20e493d11afb6e7411545f4871bafe52d1ee3799f05a",
    dense: "e0f86bee146c2aaf490937f6267e71fb96fe0a2cc8c502b56627514e1b73929c",
    "open-book":
      "26829f70e65d4790eb898fa1ed4f7c0ead3852c8d1403e5e4ba1b8d0e6bd0135",
    denseContent: "standard",
  },
  {
    // c145f53390749e588ca0ca1ae937d0382c5bcc4e
    id: "academic-os-cheatsheet/2",
    sha256: "9cb91b29ec25f5e561a6a5e98e4f6a3e3c82ea9edab1c6f98414afa30931403f",
    dense: "57cfaaf3c3e949ab8a4714591dce40aba848210d27ad400382b81bbb6208d919",
    "open-book":
      "60a2252fa5c16f8fa8e0238d524356e08393dd3b5fea93c008d55fc486a8c758",
    denseContent: "finals",
  },
  {
    // a9f7563ede0ddae60771ecc935d67bea60631e7a
    id: "academic-os-cheatsheet/2",
    sha256: "4549af4091826b8185baa37dcdc57e84703622ab2322d1846f7b35436856c854",
    dense: "13f27f191f524131b68969c274aef57b3dd22f48bed340db392d6bc867c0bb98",
    "open-book":
      "1a30383c5f0d8d5f1eaaf769a03ec9f3d7599b7e69997bc5dddb2b3b1ba67c58",
    denseContent: "inline-finals",
  },
] as const;

type TemplateIdentity = { id: string; sha256: string };

type CheckedTemplate =
  | ({ status: "canonical" } & TemplateIdentity)
  | ({ status: "legacy" } & (
      | TemplateIdentity
      | { id?: never; sha256?: never }
    ));

export const denseColumnEdgeToleranceMm = 2;

export function usesDenseFinals(
  template: CheckedTemplate,
  mode: CheatsheetConstraints["mode"],
): boolean {
  return (
    mode === "dense" &&
    template.id !== undefined &&
    template.id !== "academic-os-cheatsheet/1"
  );
}

const sample = String.raw`\SheetSetup{title={Module assessment cheatsheet}}
\Topic{Replace with the source topic}
\NamedDefinition{1}{lookup term}{Replace with the complete definition.}
\NamedResult{theorem}{Thm.}{2}{Recognizable name}{Replace with hypotheses and conclusion.}
\Proof{State the hypotheses. Use a \KeyTerm{decisive step} and justify the conclusion.}
\Worked{Q1}{Method choice}{Replace with the complete question.}{Identify the \KeyTerm{method cue}, carry out the reasoning and check the result.}`;

export function canonicalCheatsheetTemplate(
  mode: NonNullable<CheatsheetConstraints["mode"]>,
): string {
  const preamble =
    canonicalTemplateAssets["mathematics-cheatsheet-preamble"].trimEnd();
  const finals =
    canonicalTemplateAssets["mathematics-cheatsheet-finals"].trimEnd();
  return canonicalTemplateAssets["mathematics-cheatsheet-authoring"]
    .replace("{{LOCK}}", canonicalTemplateIdentity.sha256)
    .replaceAll("{{MODE}}", mode)
    .replace("{{LOGO}}", () =>
      canonicalTemplateAssets["chatgpt-logo"].trimEnd(),
    )
    .replace("{{PREAMBLE}}", () =>
      mode === "dense" ? `${preamble}\n${finals}` : preamble,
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
}): CheckedTemplate {
  if (!input.source.includes(marker)) {
    if (input.required)
      throw new Error(
        "Canonical cheatsheet template required; start with cheatsheet-tool template.",
      );
    return { status: "legacy" };
  }
  const mode = input.constraints.mode;
  if (mode === undefined)
    throw new Error("Canonical cheatsheet template requires constraints.mode.");
  const start = input.source.indexOf(contentStart);
  const end = input.source.lastIndexOf(contentEnd);
  if (start < 0 || end < start + contentStart.length)
    throw new Error(
      "Canonical cheatsheet template bytes differ from the installed lock or declared mode.",
    );
  const bodyStart = start + contentStart.length;
  const envelope =
    input.source.slice(0, bodyStart) + contentSlot + input.source.slice(end);
  const current = envelope === canonicalCheatsheetTemplate(mode);
  const digest = current || input.required ? undefined : sha256(envelope);
  const historical = historicalEnvelopes.find(
    (entry) => entry[mode] === digest,
  );
  if (!current && historical === undefined)
    throw new Error(
      "Canonical cheatsheet template bytes differ from the installed lock or declared mode.",
    );
  const body = input.source.slice(bodyStart, end);
  assertCanonicalCheatsheetContent(
    body,
    mode === "dense"
      ? (historical?.denseContent ?? "inline-finals")
      : "standard",
  );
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
  return historical === undefined
    ? { status: "canonical", ...canonicalTemplateIdentity }
    : { status: "legacy", id: historical.id, sha256: historical.sha256 };
}
