import { urecaResearchProjectStructure } from "../../contract/research-project-structure.js";
import { researchProjectControlPaths } from "../research-project-control-paths.js";
import type {
  ResearchFinding,
  ResearchProjectInventory,
  ResearchProjectProfile,
} from "../research-types.js";
import { isRecord, nonEmptyString } from "../value-shape.js";
import {
  enumField,
  exactKeys,
  isCalendarMilestoneIdentity,
  isProjectRelativePath,
  optionalText,
  readRegister,
  requiredText,
  researchControlFinding,
} from "./shared.js";

const deliverableRegisterPath = researchProjectControlPaths.deliverableRegister;
const deliverableRowsExplanation =
  "Deliverable rows use the selected profile's folder vocabulary.";
const acceptanceKinds = [
  "supervisor-acceptance",
  "programme-acceptance",
] as const;
const urecaFolders = new Set<string>(
  urecaResearchProjectStructure
    .filter(
      ([path, kind]) =>
        kind === "directory" && path.startsWith("30 Deliverables/"),
    )
    .map(([path]) => path),
);

export function validateResearchProjectDeliverableRegister(
  source: string | undefined,
  profile: ResearchProjectProfile,
): ResearchFinding {
  return inspectResearchProjectDeliverableRegister(source, profile).finding;
}

export function inspectResearchProjectDeliverableRegister(
  source: string | undefined,
  profile: ResearchProjectProfile,
): { finding: ResearchFinding; rows: Record<string, unknown>[] } {
  const parsed = readRegister(source, deliverableRegisterPath, "deliverables");
  if ("problems" in parsed) {
    return {
      finding: researchControlFinding(
        "RP-DELIVERABLES-001",
        parsed.problems,
        deliverableRegisterPath,
        "",
        deliverableRowsExplanation,
      ),
      rows: [],
    };
  }
  const seenKeys = new Set<string>();
  const seenFolders = new Set<string>();
  const problems = parsed.rows.flatMap((row, index) => {
    const position = index + 1;
    if (!isRecord(row)) return [`Deliverable ${position} is not a mapping.`];
    const rowProblems: string[] = [];
    exactKeys(
      row,
      ["key", "folder", "status", "authority", "milestone", "status_evidence"],
      ["key", "folder", "status", "authority"],
      `Deliverable ${position}`,
      rowProblems,
    );
    requiredText(
      row,
      ["key", "folder", "authority"],
      `Deliverable ${position}`,
      rowProblems,
    );
    optionalText(row, ["milestone"], `Deliverable ${position}`, rowProblems);
    if (
      row.milestone !== undefined &&
      nonEmptyString(row.milestone) &&
      !isCalendarMilestoneIdentity(row.milestone)
    ) {
      rowProblems.push(
        `Deliverable ${position} milestone must be an Academic/<event-id> Live Calendar identity.`,
      );
    }
    enumField(
      row,
      "status",
      [
        "not-started",
        "working",
        "supervisor-review",
        "ready",
        "submitted",
        "accepted",
      ],
      `Deliverable ${position}`,
      rowProblems,
    );
    if (nonEmptyString(row.key)) {
      if (seenKeys.has(row.key)) {
        rowProblems.push(`Deliverable ${position} repeats key ${row.key}.`);
      }
      seenKeys.add(row.key);
    }
    if (nonEmptyString(row.folder)) {
      if (seenFolders.has(row.folder)) {
        rowProblems.push(
          `Deliverable ${position} repeats folder ${row.folder}.`,
        );
      }
      seenFolders.add(row.folder);
      if (
        !isProjectRelativePath(row.folder) ||
        !row.folder.startsWith("30 Deliverables/")
      ) {
        rowProblems.push(
          `Deliverable ${position} folder must be a normalized path beneath 30 Deliverables.`,
        );
      } else if (profile === "ureca" && !urecaFolders.has(row.folder)) {
        rowProblems.push(
          `Deliverable ${position} folder ${row.folder} is not derived by the ureca profile.`,
        );
      }
    }
    return rowProblems;
  });
  return {
    finding: researchControlFinding(
      "RP-DELIVERABLES-001",
      problems,
      deliverableRegisterPath,
      `Deliverable Register declares ${parsed.rows.length} ${profile} row${parsed.rows.length === 1 ? "" : "s"} with the required fields and folder vocabulary.`,
      deliverableRowsExplanation,
    ),
    rows: problems.length === 0 ? parsed.rows.filter(isRecord) : [],
  };
}

export function validateResearchProjectDeliverableStatus(
  deliverables: ReturnType<typeof inspectResearchProjectDeliverableRegister>,
  inventory: ResearchProjectInventory,
  separateControls: readonly ResearchFinding[],
): ResearchFinding {
  const problems = [...separateControls, deliverables.finding].flatMap(
    (control) =>
      control.status === "pass"
        ? []
        : [
            `The separate authority check failed for ${control.path} (${control.ruleId}).`,
          ],
  );
  const rowsToCheck = deliverables.rows
    .map((row, index) => ({ row, label: `Deliverable ${index + 1}` }))
    .filter(
      ({ row }) =>
        row.status === "submitted" ||
        row.status === "accepted" ||
        row.status_evidence !== undefined,
    );
  if (rowsToCheck.length > 0) {
    const files = new Set(
      inventory.entries
        .filter(
          ({ path, kind }) =>
            kind === "file" &&
            path.startsWith("30 Deliverables/") &&
            /\.md$/iu.test(path),
        )
        .map(({ path }) => path),
    );
    for (const { row, label } of rowsToCheck) {
      problems.push(...statusEvidenceProblems(row, label, files));
    }
  }
  return researchControlFinding(
    "RP-DELIVERABLES-003",
    problems,
    deliverableRegisterPath,
    "Definition, Task and Deliverable fields are separate. Submitted and accepted rows carry the required locator shape. Evidence content requires human inspection.",
    "Deliverable status, Tasks and Calendar have separate authorities.",
  );
}

function statusEvidenceProblems(
  row: Record<string, unknown>,
  label: string,
  files: ReadonlySet<string>,
): string[] {
  const expectedKinds =
    row.status === "submitted"
      ? ["submission"]
      : row.status === "accepted"
        ? acceptanceKinds
        : undefined;
  const evidence = row.status_evidence;
  if (evidence === undefined && expectedKinds === undefined) return [];
  if (!isRecord(evidence)) {
    return [
      expectedKinds === undefined
        ? `${label} status_evidence must be a mapping.`
        : `${label} ${row.status} status requires a ${expectedKinds.join(" or ")} evidence locator.`,
    ];
  }

  const problems: string[] = [];
  exactKeys(
    evidence,
    ["kind", "locator"],
    ["kind", "locator"],
    `${label} status_evidence`,
    problems,
  );
  enumField(
    evidence,
    "kind",
    expectedKinds ?? ["submission", ...acceptanceKinds],
    `${label} status_evidence`,
    problems,
  );
  if (
    !nonEmptyString(evidence.locator) ||
    evidence.locator === row.authority ||
    !isStatusEvidenceLocator(evidence.locator, row.folder, files)
  ) {
    problems.push(
      `${label} status_evidence locator must point to an inventoried Markdown record in its deliverable folder or an HTTPS evidence page, distinct from programme requirements and compiled artifacts.`,
    );
  }
  return problems;
}

function isStatusEvidenceLocator(
  locator: string,
  folder: unknown,
  files: ReadonlySet<string>,
): boolean {
  if (locator.startsWith("https://")) {
    if (!/^https:\/\/[^/\s]+/u.test(locator) || /[\s\\]/u.test(locator))
      return false;
    const url = URL.parse(locator);
    if (url === null || url.username !== "" || url.password !== "")
      return false;
    try {
      return !/\.(?:pdf|tex)$/iu.test(decodeURIComponent(url.pathname));
    } catch {
      return false;
    }
  }
  return (
    nonEmptyString(folder) &&
    isProjectRelativePath(locator) &&
    locator.startsWith(`${folder}/`) &&
    files.has(locator)
  );
}
