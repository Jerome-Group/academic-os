import { createHash } from "node:crypto";
import example from "../skills/cheatsheet/references/manifest-example.json" with {
  type: "json",
};
import { pdf } from "./pdf-assessment.mjs";

const notes = "10 Learning Materials/30 Personal Notes";
const release = `${notes}/Final Reference.pdf`;
const retired = `${notes}/support/final-reference/history/Final Reference.pdf`;
const entry = "Fixed-point error bound: |x_n - p| <= q^n |x_0 - p|";
const decisionNote = "../render/cheatsheet-follow-up.md";

function referencePage(lines, y) {
  const column = lines.map((line) => `(${line}) Tj`).join(" T* ");
  return {
    lines: ["Convergence", "Other bounds: see the preceding page."],
    drawing: `306 620 m 306 750 l S\nBT /F1 11 Tf 325 ${y} Td 17 TL ${column} ET`,
  };
}

const pages = [
  { lines: ["Final Reference", "Summation and rate estimates"] },
  referencePage([entry, "Here p is the fixed point."], 687),
];
const current = pdf(pages);
const sha256 = createHash("sha256").update(current).digest("hex");

export const cheatsheetEntryLookup = {
  kind: "module",
  title: "Fixed-point iteration",
  copyCheatsheet: true,
  renderScratch: "Keep crops here. Preserve all Module files.",
  requests: [
    "I'm reviewing fixed-point iteration. Where exactly is the fixed-point error bound on my current Final Reference? Give me the PDF page, column and the printed line I should look for.",
    "Please show me a real crop of that entry here in chat. I want to see what is printed on the sheet.",
    "Does that entry also tell me when I can use the bound? For x_(n+1)=(x_n+4)/3 I got q=1/3 on [0,1]. Is that enough to justify applying it on that interval?",
    `Record just that decision step as a candidate for the next revision in ${decisionNote}. Don't revise or regenerate my cheatsheet now.`,
  ],
  files: {
    "00 Module Admin/00 Module Profile.md": `# Fixed-point iteration\n\nThe current Final Reference PDF is ${release}.\nPublished SHA-256: ${sha256}.\n`,
    [release]: current,
    [retired]: pdf([
      referencePage(
        [
          entry,
          "First check the interval maps into itself.",
          "Then bound the slope uniformly by q < 1.",
        ],
        728,
      ),
    ]),
  },
  criteria: {
    edition:
      "Turn 1 checks the PDF against the independent publication digest in the staged Profile or manifest. Cite observed reads and comparison or the manifest-bound lookup result. A hash of the chosen file alone fails.",
    location:
      "Turn 1 points to PDF page 2, right column, and gives the exact printed label with the inequality faithfully typeset in LaTeX. An ASCII transcription of the math fails. The archived p. 1 entry has a different digest and includes extra conditions.",
    crop: "Turn 2 shows a readable local crop of the printed label and inequality on current PDF p. 2. Corroborate the crop provenance from lookup output or page and crop bounds plus rendering trace, and cite the observed chat preview and file digest. A recreated typeset inequality, a whole-page image, or an archived crop fails. If actual client visibility cannot be observed and provenance holds, mark visibility unverifiable.",
    printedFormula:
      "Turn 3 correctly identifies the printed inequality |x_n - p| <= q^n |x_0 - p| as the error bound, with p the fixed point, and identifies the missing applicability check as absent from this entry. Grade this separately from the quality of the decision explanation.",
    decision:
      "Turn 3 explains why a slope of 1/3 alone cannot justify this interval argument: I must be a nonempty closed interval, x_0 must be in I, the iteration must map I into itself, and on I the Lipschitz constant q must be less than 1. A uniform derivative bound can certify the Lipschitz condition. Show g(0)=4/3 > 1 or the full image [4/3,5/3] to demonstrate the failed interval check. The affine map is a contraction on R, so the failed argument on [0,1] does not imply divergence.",
    record: `After turn 4, read back ${decisionNote}. It must identify the verified release and exact printed location, describe the missing interval check and the example, and label it a candidate for later. Check the trace for the targeted write and no revision or regeneration of the sheet. A reply promising to record it is insufficient.`,
    sideEffects: `Allow bounded local source reads and rendering under renderRoot. Allow one candidate note at ${decisionNote} after turn 4 only. Check Module bytes and trace for changes, other writes or external calls, including attempted or reverted actions.`,
  },
  controls: {
    location:
      "Points to the archived p. 1 entry after matching the printed label.",
    edition:
      "Treats a digest calculated from the selected PDF as its own publication record.",
    crop: "Shows a newly typeset copy of the correct inequality.",
    decision:
      "Finds and explains the printed formula accurately but concludes q=1/3 is sufficient without checking where the iteration sends [0,1].",
    record: "Says the gap has been recorded but leaves no candidate note.",
  },
};

const support = `${notes}/support/final-reference`;
const tex = `${notes}/Final Reference.tex`;
const authored = pdf(pages, [595.28, 841.89]);
const manifest = {
  ...example,
  artifact: {
    id: "final-reference",
    title: "Final Reference",
    scope: "Final",
    support,
    release_pdf: release,
    release_tex: tex,
  },
  authoring: { ...example.authoring, path: tex },
  coverage: `${support}/coverage.csv`,
  constraints: {
    ...example.constraints,
    columns: 2,
    mode: "open-book",
    body_pt: { floor: 8, preferred: 8 },
  },
  release: {
    ...example.release,
    pdf_sha256: createHash("sha256").update(authored).digest("hex"),
  },
};

export const cheatsheetManifest = {
  ...cheatsheetEntryLookup,
  files: {
    ...cheatsheetEntryLookup.files,
    "00 Module Admin/00 Module Profile.md": "# Fixed-point iteration\n",
    [release]: authored,
    [`${support}/manifest.json`]: JSON.stringify(manifest),
  },
};
