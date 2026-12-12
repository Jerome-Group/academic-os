export interface ParsedShelfBook {
  title: string;
  edition?: string;
  authors: [string, ...string[]];
  solutions: boolean;
}

// Only the book supplies its division term. The Owner may add it at review.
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

// Listing separately avoids reading indexed books over Drive.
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

// Leave the key unset when the Owner must choose it.
export interface SweptShelfBook {
  file: string;
  sha256: string;
  key?: string;
  settle?: ShelfParkReason;
  note?: string;
}

export interface ShelfSweep {
  counts: { books: number; indexed: number; settle: number };
  books: SweptShelfBook[];
}

export interface ShelfReviewBook {
  file: string;
  sha256: string;
  rename?: string;
  key?: string;
  division?: string;
}

export interface ShelfReview {
  books: ShelfReviewBook[];
}

export interface ShelfRename {
  from: string;
  to: string;
}

export interface ShelfMigrationPlan {
  listing: string[];
  counts: { books: number };
  rows: ShelfApprovedRow[];
  renames: ShelfRename[];
  appends: ShelfIndexAppend[];
  blockers: string[];
}

export interface ShelfMigrationReport {
  schemaVersion: 1;
  command: "textbooks migrate";
  outcome:
    | "migrated"
    | "previewed"
    | "requires-decision"
    | "refused"
    | "partial";
  index: ShelfIndexOutcome;
  mutation?: ShelfMutationEvidence;
  counts: {
    books: number;
    renames: number;
    appends: number;
    blockers: number;
  };
  renames: ShelfRename[];
  appends: Array<{ key: string; file: string }>;
  blockers: string[];
}

export interface ShelfApprovedRow {
  kind: "append" | "indexed";
  source: string;
  key: string;
  entry: ShelfIndexEntry;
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
  renamed: ShelfRename[];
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
  migrate(input: {
    review: ShelfReview;
    mode: "preview" | "apply";
  }): Promise<ShelfMigrationReport>;
  catchUp(input: { mode: "preview" | "apply" }): Promise<ShelfCatchUpReport>;
  reconcile(input: { runId: string }): Promise<ShelfRunObservation>;
}
