import { recover } from "./failure.js";
import type { MixedRecord } from "./schema.js";

type RowPredicate = (record: MixedRecord) => unknown;
type RecordKind = MixedRecord["kind"];
type RecordOf<K extends RecordKind> = Extract<MixedRecord, { kind: K }>;

export class LedgerHistory implements Iterable<MixedRecord> {
  constructor(
    private readonly size: () => number,
    private readonly read: (index: number) => MixedRecord | undefined,
    private readonly kindAt: (index: number) => RecordKind | undefined,
  ) {}

  get length(): number {
    return this.size();
  }

  at(index: number): MixedRecord | undefined {
    const position = index >= 0 ? index : this.length + index;
    if (position >= 0 && position < this.length)
      return this.requireRow(position);
    return undefined;
  }

  private requireRow(index: number): MixedRecord {
    const row = this.read(index);
    if (!row)
      recover("journal-recovery-required", "Mixed ledger row is missing.");
    return row;
  }

  *from(start: number): IterableIterator<MixedRecord> {
    const limit = this.length;
    for (let index = start; index < limit; index++)
      yield this.requireRow(index);
  }

  [Symbol.iterator](): IterableIterator<MixedRecord> {
    return this.from(0);
  }

  find<S extends MixedRecord>(
    predicate: (record: MixedRecord) => record is S,
  ): S | undefined;
  find(predicate: RowPredicate): MixedRecord | undefined;
  find(predicate: RowPredicate): MixedRecord | undefined {
    for (const row of this) if (predicate(row)) return row;
    return undefined;
  }

  findLast<S extends MixedRecord>(
    predicate: (record: MixedRecord) => record is S,
  ): S | undefined;
  findLast(predicate: RowPredicate): MixedRecord | undefined;
  findLast(predicate: RowPredicate): MixedRecord | undefined {
    for (let index = this.length - 1; index >= 0; index--) {
      const row = this.requireRow(index);
      if (predicate(row)) return row;
    }
    return undefined;
  }

  some(predicate: RowPredicate): boolean {
    return this.find(predicate) !== undefined;
  }

  ofKind<K extends RecordKind>(
    kind: K,
    reverse = false,
  ): IterableIterator<RecordOf<K>> {
    return this.ofKinds([kind], reverse);
  }

  *ofKinds<const K extends RecordKind>(
    kinds: readonly K[],
    reverse = false,
  ): IterableIterator<RecordOf<K>> {
    const selected = new Set<RecordKind>(kinds);
    const limit = this.length;
    for (let offset = 0; offset < limit; offset++) {
      const position = reverse ? limit - offset - 1 : offset;
      const kind = this.kindAt(position);
      if (kind === undefined || !selected.has(kind)) continue;
      const record = this.requireRow(position);
      if (record.kind !== kind)
        recover(
          "journal-recovery-required",
          "Mixed ledger reference has another record kind.",
        );
      yield record as RecordOf<K>;
    }
  }

  findKind<K extends RecordKind>(
    kind: K,
    predicate: (record: RecordOf<K>) => unknown,
    reverse = false,
  ): RecordOf<K> | undefined {
    for (const record of this.ofKind(kind, reverse))
      if (predicate(record)) return record;
    return undefined;
  }

  filter<S extends MixedRecord>(
    predicate: (record: MixedRecord) => record is S,
  ): S[];
  filter(predicate: RowPredicate): MixedRecord[];
  filter(predicate: RowPredicate): MixedRecord[] {
    const result: MixedRecord[] = [];
    for (const row of this) if (predicate(row)) result.push(row);
    return result;
  }

  flatMap<T>(project: (record: MixedRecord) => readonly T[]): T[] {
    const result: T[] = [];
    for (const row of this)
      for (const value of project(row)) result.push(value);
    return result;
  }
}
