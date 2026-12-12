const orderingPrefix = /^\d{2} /u;

export function unnumberedSourcePath(sourcePath: string): string {
  return sourcePath
    .split("/")
    .map((segment) => segment.replace(orderingPrefix, ""))
    .join("/")
    .replace(/ \[source [a-f0-9]{64}(?: revision [a-f0-9]{24,64})?\]/gu, "");
}
