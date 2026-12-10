export const researchProjectControlPaths = {
  profile: "00 Project Admin/00 Project Profile.md",
  definition: "00 Project Admin/10 Project Definition.yaml",
  sourceRegister: "00 Project Admin/20 Source Register.yaml",
  taskRegister: "00 Project Admin/30 Task Register.yaml",
  researchMap: "00 Project Admin/40 Research Map.yaml",
  deliverableRegister: "00 Project Admin/50 Deliverable Register.yaml",
  contributionAndAiUse: "00 Project Admin/60 Contribution and AI Use.md",
  claims: "70 Research/CLAIMS.md",
  questions: "70 Research/QUESTIONS.md",
  schedule: "20 Supervisor Meetings/SCHEDULE.md",
  agents: "AGENTS.md",
  claude: "CLAUDE.md",
  context: "CONTEXT.md",
  structureAndNaming: "docs/00 Structure and Naming.md",
  sourcesAndProvenance: "docs/10 Sources and Provenance.md",
  researchProcedure: "docs/20 Research Procedure.md",
  deliverablesProcedure: "docs/30 Deliverables Procedure.md",
} as const;

export const researchProjectJsonControlPaths = {
  ...researchProjectControlPaths,
  definition: "00 Project Admin/10 Project Definition.json",
  sourceRegister: "00 Project Admin/20 Source Register.json",
  taskRegister: "00 Project Admin/30 Task Register.json",
  researchMap: "00 Project Admin/40 Research Map.json",
  deliverableRegister: "00 Project Admin/50 Deliverable Register.json",
} as const;

export type ResearchProjectRecordFormat = "json" | "legacy-yaml";

export function researchProjectPaths(format: ResearchProjectRecordFormat) {
  return format === "json"
    ? researchProjectJsonControlPaths
    : researchProjectControlPaths;
}

export function researchProjectStructureForFormat(
  structure: ReadonlyArray<readonly [string, "directory" | "file"]>,
  format: ResearchProjectRecordFormat,
): Array<readonly [string, "directory" | "file"]> {
  const selected = researchProjectPaths(format);
  const names = Object.keys(researchProjectControlPaths) as Array<
    keyof typeof researchProjectControlPaths
  >;
  const mapping = new Map<string, string>(
    names.flatMap((name) => [
      [researchProjectControlPaths[name], selected[name]] as const,
      [researchProjectJsonControlPaths[name], selected[name]] as const,
    ]),
  );
  return structure.map(
    ([path, kind]) => [mapping.get(path) ?? path, kind] as const,
  );
}

export interface ResearchProjectControls
  extends Partial<Record<keyof typeof researchProjectControlPaths, string>> {
  recordFormat?: ResearchProjectRecordFormat;
  meetingNotes?: Readonly<Record<string, string>>;
  sharedControls?: Readonly<Record<string, string>>;
}

export function renderResearchProjectTemplate(
  body: string,
  folder: string,
  format: ResearchProjectRecordFormat,
): string {
  const selected = researchProjectPaths(format);
  let rendered = body.replaceAll("{{PROJECT_NAME}}", folder);
  for (const name of Object.keys(researchProjectControlPaths) as Array<
    keyof typeof researchProjectControlPaths
  >) {
    rendered = rendered.replaceAll(
      researchProjectJsonControlPaths[name],
      selected[name],
    );
  }
  return rendered;
}
