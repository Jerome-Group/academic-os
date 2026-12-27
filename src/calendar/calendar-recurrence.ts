export function trimCalendarRecurrence(
  recurrence: string[],
  splitInstant: string,
): string[] {
  const previous = new Date(Date.parse(splitInstant) - 1_000).toISOString();
  const until = /^\d{4}-\d{2}-\d{2}$/u.test(splitInstant)
    ? previous.slice(0, 10).replaceAll("-", "")
    : previous.replace(/[-:]/gu, "").replace(/\.\d{3}Z$/u, "Z");
  return mapRuleParts(recurrence, (parts) => [
    ...parts.filter((part) => !/^(?:UNTIL|COUNT)=/u.test(part)),
    `UNTIL=${until}`,
  ]);
}

export function futureCalendarRecurrence(
  recurrence: string[],
  priorOccurrenceCount: number,
): string[] {
  return mapRuleParts(recurrence, (parts) =>
    parts.map((part) => {
      const count = part.match(/^COUNT=(\d+)$/u)?.[1];
      if (count === undefined) return part;
      const remaining = Number.parseInt(count, 10) - priorOccurrenceCount;
      if (remaining < 1)
        throw new Error("Recurring split has no future occurrences.");
      return `COUNT=${remaining}`;
    }),
  );
}

function mapRuleParts(
  recurrence: string[],
  transform: (parts: string[]) => string[],
): string[] {
  return recurrence.map((line) =>
    line.startsWith("RRULE:")
      ? `RRULE:${transform(line.slice(6).split(";")).join(";")}`
      : line,
  );
}
