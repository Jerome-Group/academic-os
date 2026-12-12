export interface ParsedShelfBook {
  title: string;
  edition?: string;
  authors: [string, ...string[]];
  solutions: boolean;
}

export interface ShelfIndexEntry {
  file: string;
  title: string;
  edition?: string;
  authors: string[];
  division?: string;
  sha256: string;
}

export interface ShelfIndex {
  books: Record<string, ShelfIndexEntry>;
}

export interface ShelfIndexAppend {
  key: string;
  entry: ShelfIndexEntry;
}

export interface ShelfReader {
  listBooks(): Promise<string[]>;
  checksum(file: string): Promise<string>;
}

export interface ShelfIndexReader {
  read(): Promise<ShelfIndex>;
}

export type ShelfParkReason =
  | "unparseable-name"
  | "key-collision"
  | "checksum-duplicate";

export interface ParkedShelfBook {
  file: string;
  reason: ShelfParkReason;
  note: string;
}

export interface ShelfCatchUpPlan {
  listing: string[];
  counts: { books: number; indexed: number };
  appends: ShelfIndexAppend[];
  parked: ParkedShelfBook[];
}

export interface ShelfCatchUpReport {
  schemaVersion: 1;
  command: "textbooks catch-up";
  outcome:
    | "caught-up"
    | "previewed"
    | "requires-decision"
    | "refused"
    | "partial";
  index: ShelfIndexOutcome;
  mutation?: ShelfMutationEvidence;
  counts: {
    books: number;
    indexed: number;
    appends: number;
    parked: number;
  };
  appends: Array<{ key: string; file: string }>;
  parked: ParkedShelfBook[];
}

export type ShelfIndexOutcome =
  | "written"
  | "not-written"
  | "published-unconfirmed"
  | "unknown";

export interface ShelfMutationEvidence {
  runId?: string;
  journal: string;
  captures: string[];
  reasons: string[];
  recovery?: ShelfRunObservation;
}

export interface ShelfRunObservation {
  schemaVersion: 1;
  command: "textbooks reconcile";
  runId: string;
  journal: string;
  state: "applied" | "unapplied" | "partial";
  index: ShelfIndexOutcome;
  paths: string[];
  evidence: string[];
}

export interface FileShelf {
  catchUp(input: { mode: "preview" | "apply" }): Promise<ShelfCatchUpReport>;
  reconcile(input: { runId: string }): Promise<ShelfRunObservation>;
}
