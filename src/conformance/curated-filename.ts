function isCalendarDay(value: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return (
    year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= (days[month - 1] ?? 0)
  );
}

function isNumericToken(token: string): boolean {
  return (
    /^[0-9]{1,2}$/u.test(token) ||
    /^[1-9][0-9]{3}$/u.test(token) ||
    isCalendarDay(token)
  );
}

export function isCuratedFileName(name: string, moduleCode: string): boolean {
  const match = /^([^.]+)\.([a-z0-9]+)$/u.exec(name);
  if (match === null || !name.startsWith(`${moduleCode}_`)) return false;
  const tokens = (match[1] ?? "").slice(moduleCode.length + 1).split("_");
  const title = (token: string) => /^[A-Z][A-Za-z0-9]*$/u.test(token);
  return (
    !/^[A-Z]{2,4}\d{4}[A-Z]?$/iu.test(tokens[0] ?? "") &&
    !/(?:^|_)(?:\d{4}_\d{4}|AY(?:\d{2}|\d{4})_(?:\d{2}|\d{4}))(?:_|$)/iu.test(
      match[1] ?? "",
    ) &&
    tokens.some(title) &&
    tokens.every((token) => title(token) || isNumericToken(token))
  );
}
