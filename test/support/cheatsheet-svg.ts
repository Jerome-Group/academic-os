export function svgPaths(svg: string): Record<string, string>[] {
  return Array.from(svg.matchAll(/<path\s+([^>]+)>/gu), ([, attributes]) =>
    Object.fromEntries(
      Array.from(
        (attributes ?? "").matchAll(
          /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu,
        ),
        ([, name, double, single]) => [name, double ?? single],
      ),
    ),
  );
}

const coordinate = String.raw`([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)`;
const segment = new RegExp(
  `^M\\s*${coordinate}[,\\s]+${coordinate}\\s*L\\s*${coordinate}[,\\s]+${coordinate}`,
  "iu",
);

export function svgPathFirstSegment(path: string) {
  const coordinates = segment.exec(path);
  if (coordinates === null) return undefined;
  const [, x0, y0, x1, y1] = coordinates;
  return { x0: Number(x0), y0: Number(y0), x1: Number(x1), y1: Number(y1) };
}
