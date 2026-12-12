import { pinnedDocumentPaths } from "../contract/pinned-documents.js";
import { controlFinding, failedControl } from "./control-finding.js";
import { escapeRegex, sectionBody } from "./markdown-control-helpers.js";
import type { Finding } from "./types.js";

const agentsPath = pinnedDocumentPaths.agents;
const agentSections = [
  "Start here",
  "Routes",
  "Safety",
  "Verify the result",
  "Module-specific instructions",
];
const routes = [
  "Curation",
  "Teaching",
  "Cheatsheets",
  "Tutorials",
  "Textbooks",
  "Tasks",
  "Assessments",
  "Projects/Labs",
  "Maintenance",
];
const repositoryWorkflowTerms = ["git", "pull request", "coding standard"];

export function validateAgents(
  source: string | undefined,
  moduleCode: string,
): Finding {
  if (source === undefined) {
    return failedControl("MF-AGENTS-001", agentsPath, [
      `No readable control exists at ${agentsPath}.`,
    ]);
  }
  const problems = [
    ...sectionProblems(source, moduleCode),
    ...routeProblems(sectionBody(source, "Routes")),
    ...["pstack:poteto-mode", "00 Module Admin/00 Module Profile.md"].flatMap(
      (pointer) =>
        source.includes(`\`${pointer}\``)
          ? []
          : [`AGENTS.md has no ${pointer} pointer.`],
    ),
    ...repositoryWorkflowProblems(source),
  ];
  return problems.length === 0
    ? controlFinding(
        "MF-AGENTS-001",
        agentsPath,
        "pass",
        "AGENTS.md has a supported ordered layout, all nine route pointers, and the Pstack and Profile pointers.",
        "Module instructions are a concise local router.",
      )
    : failedControl("MF-AGENTS-001", agentsPath, problems);
}

function sectionProblems(source: string, moduleCode: string): string[] {
  const headings = source
    .split(/\r?\n/)
    .flatMap((line) =>
      line.startsWith("# ")
        ? [line.slice(2)]
        : line.startsWith("## ")
          ? [line.slice(3)]
          : [],
    );
  const expected = [moduleCode, ...agentSections];
  return headings.length === expected.length &&
    headings.every((heading, index) => heading === expected[index])
    ? []
    : [
        `Section headings are ${JSON.stringify(headings)}; expected ${JSON.stringify(expected)}.`,
      ];
}

function routeProblems(routeBody: string): string[] {
  const bullets = routeBody.split(/(?:^|\r?\n)- /u).slice(1);
  return routes.flatMap((route) => {
    const bullet = bullets.find((candidate) =>
      candidate.startsWith(`**${route}**`),
    );
    if (bullet === undefined) return [`${route} has no route bullet.`];
    return /`[^`]+`/u.test(bullet)
      ? []
      : [`${route} route has no backticked context pointer.`];
  });
}

function repositoryWorkflowProblems(source: string): string[] {
  return repositoryWorkflowTerms.flatMap((term) =>
    new RegExp(`\\b${escapeRegex(term)}`, "iu").test(source)
      ? [
          `Instructions contain prohibited repository-workflow term ${JSON.stringify(term)}.`,
        ]
      : [],
  );
}
