import type { ParsedShelfBook, ShelfIndexEntry } from "./types.js";

export function shelfIndexEntry(input: {
  file: string;
  book: ParsedShelfBook;
  sha256: string;
}): ShelfIndexEntry {
  return {
    file: input.file,
    title: input.book.title,
    ...(input.book.edition === undefined
      ? {}
      : { edition: input.book.edition }),
    authors: [...input.book.authors],
    sha256: input.sha256,
  };
}
