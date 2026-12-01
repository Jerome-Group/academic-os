type ByteRange = { startByte: number; endByte: number };
type ContextLine = ByteRange & { text: string };

export type ContextSpan = ByteRange &
  (
    | { kind: "seed-scaffold" | "whitespace" }
    | { kind: "term-candidate"; term: string; meaning: string }
    | {
        kind: "unresolved";
        reason: "layout" | "prose" | "unsupported-block" | "duplicate-term";
      }
  );

const termLine = /^(?:- )?\*\*([^*]+)\*\*(?: —|:) (\S.*)$/u;
const termParagraph = /^\*\*([^*]+)\*\*:[ \t]*$/u;
const literalStart = /^(?:\p{L}|\p{N}|_(?=\p{L}))/u;
const orderedListMarker = /^\d+[.)](?:\s|$)/u;
const opaqueBlock =
  /^ {0,3}(?:`{3,}|~{3,}|:{3,}|\$\$|<(?:[!?/]|[A-Za-z][A-Za-z0-9-]*(?=[\t />])))/u;

function* contextBlocks(lines: readonly ContextLine[]) {
  let block: ContextLine[] = [];
  for (const line of lines) {
    if (line.text.trim() !== "") block.push(line);
    else {
      if (block.length) yield block;
      block = [];
      yield [line];
    }
  }
  if (block.length) yield block;
}

function inlineCandidate({
  text,
  startByte,
  endByte,
}: ContextLine): ContextSpan | undefined {
  const match = termLine.exec(text);
  const term = match?.[1];
  const meaning = match?.[2];
  return term && term === term.trim() && meaning
    ? { startByte, endByte, kind: "term-candidate", term, meaning }
    : undefined;
}

function projectBlock(block: readonly ContextLine[]): ContextSpan[] {
  const [first, ...body] = block;
  if (!first) return [];
  const range = {
    startByte: first.startByte,
    endByte: block.at(-1)?.endByte ?? first.endByte,
  };
  if (first.text.trim() === "") return [{ ...range, kind: "whitespace" }];
  const inline = block.map(inlineCandidate);
  if (inline.every((span) => span !== undefined)) return inline;
  const term = termParagraph.exec(first.text)?.[1];
  if (
    term &&
    term === term.trim() &&
    body.length > 0 &&
    body.every(
      ({ text }) => literalStart.test(text) && !orderedListMarker.test(text),
    )
  )
    return [
      {
        ...range,
        kind: "term-candidate",
        term,
        meaning: body.map(({ text }) => text).join("\n"),
      },
    ];
  return [
    {
      ...range,
      kind: "unresolved",
      reason: term || inline.some(Boolean) ? "unsupported-block" : "prose",
    },
  ];
}

export function contextPreviewSpans(
  source: string,
  module: string,
  title: string,
): ContextSpan[] {
  if (source.length === 0) return [];
  let offset = 0;
  const lines = source
    .split(/(?<=\n)/u)
    .filter(Boolean)
    .map((raw) => {
      const startByte = offset;
      offset += Buffer.byteLength(raw);
      return { startByte, endByte: offset, text: raw.replace(/\r?\n$/u, "") };
    });
  const language = lines.findIndex(({ text }) => text === "## Language");
  const prefix = lines.slice(0, language + 1);
  const headings = lines.filter(({ text }) =>
    /^ {0,3}#{1,6}(?:[ \t]|$)/u.test(text),
  );
  const seed = [
    `# ${module} — ${title}`,
    `Purpose: organise learning and work for ${module}.`,
    "## Language",
  ];
  if (
    language < 0 ||
    headings.length !== 2 ||
    prefix
      .filter(({ text }) => text.trim() !== "")
      .map(({ text }) => text)
      .join("\n") !== seed.join("\n") ||
    source.includes("<!--") ||
    lines.some(({ text }) => opaqueBlock.test(text) || text.includes("\r"))
  )
    return [
      {
        startByte: 0,
        endByte: Buffer.byteLength(source),
        kind: "unresolved",
        reason: "layout",
      },
    ];

  const spans: ContextSpan[] = [
    {
      startByte: 0,
      endByte: prefix.at(-1)?.endByte ?? 0,
      kind: "seed-scaffold",
    },
  ];
  const labels = new Map<string, number>();
  for (const block of contextBlocks(lines.slice(language + 1))) {
    for (const span of projectBlock(block)) {
      spans.push(span);
      if (span.kind === "term-candidate") {
        const key = span.term.normalize("NFC");
        labels.set(key, (labels.get(key) ?? 0) + 1);
      }
    }
  }

  return spans.map((span) =>
    span.kind === "term-candidate" &&
    (labels.get(span.term.normalize("NFC")) ?? 0) > 1
      ? {
          startByte: span.startByte,
          endByte: span.endByte,
          kind: "unresolved",
          reason: "duplicate-term",
        }
      : span,
  );
}
