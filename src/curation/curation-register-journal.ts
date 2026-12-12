import { openRunJournal, type RunJournal } from "../mounted/run-journal.js";

export interface CurationRegisterJournalSubject {
  module: string;
  semester: string;
  path: string;
}

type CurationRegisterJournalBody =
  | { type: "intent"; appended: number; from: string; to: string }
  | { type: "result"; outcome: "appended" }
  | { type: "refused"; evidence: string };

export type CurationRegisterJournalEntry = CurationRegisterJournalSubject &
  CurationRegisterJournalBody;

export type CurationRegisterJournal = RunJournal<CurationRegisterJournalEntry>;

export async function openCurationRegisterJournal(input: {
  stateRoot: string;
  kind: "curation-identity" | "curation-rederivation";
}): Promise<CurationRegisterJournal> {
  return await openRunJournal<CurationRegisterJournalEntry>(input);
}
