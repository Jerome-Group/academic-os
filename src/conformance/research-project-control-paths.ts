export const researchProjectControlPaths = {
  profile: "00 Project Admin/00 Project Profile.md",
  definition: "00 Project Admin/10 Project Definition.json",
  sourceRegister: "00 Project Admin/20 Source Register.json",
  taskRegister: "00 Project Admin/30 Task Register.json",
  researchMap: "00 Project Admin/40 Research Map.json",
  deliverableRegister: "00 Project Admin/50 Deliverable Register.json",
  contributionAndAiUse: "00 Project Admin/60 Contribution and AI Use.md",
  claims: "70 Research/CLAIMS.md",
  questions: "70 Research/QUESTIONS.md",
  schedule: "20 Supervisor Meetings/SCHEDULE.md",
  agents: "AGENTS.md",
  structureAndNaming: "docs/00 Structure and Naming.md",
  sourcesAndProvenance: "docs/10 Sources and Provenance.md",
  researchProcedure: "docs/20 Research Procedure.md",
  deliverablesProcedure: "docs/30 Deliverables Procedure.md",
} as const;

export interface ResearchProjectControls
  extends Partial<Record<keyof typeof researchProjectControlPaths, string>> {
  meetingNotes?: Readonly<Record<string, string>>;
  sharedControls?: Readonly<Record<string, string>>;
}

export function renderResearchProjectTemplate(
  body: string,
  folder: string,
): string {
  return body.replaceAll("{{PROJECT_NAME}}", folder);
}
