export const taskRegisterPath = "00 Module Admin/30 Task Register.json";

export const taskStatuses = ["open", "completed", "cancelled"] as const;

export const moduleTaskProvenanceKeys = [
  "assessment",
  "source",
  "milestone",
] as const;

export const researchTaskProvenanceKeys = [
  ...moduleTaskProvenanceKeys,
  "claim",
  "meeting",
  "deliverable",
] as const;
