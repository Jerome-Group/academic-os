export function parseTransportJson(bytes: Uint8Array): unknown {
  const source = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
  const value: unknown = JSON.parse(source);
  const containers: (Set<string> | null)[] = [];
  for (let offset = 0; offset < source.length; offset++) {
    const character = source[offset];
    if (character === "{") containers.push(new Set());
    else if (character === "[") containers.push(null);
    else if (character === "}" || character === "]") {
      containers.pop();
    } else if (character === '"') {
      const start = offset;
      while (++offset < source.length) {
        if (source[offset] === "\\") offset++;
        else if (source[offset] === '"') break;
      }
      let next = offset + 1;
      while (/\s/u.test(source[next] ?? "x")) next++;
      if (source[next] !== ":") continue;
      const key: unknown = JSON.parse(source.slice(start, offset + 1));
      if (typeof key !== "string") throw new Error("Invalid JSON object key.");
      const keys = containers.at(-1);
      if (!keys || keys.has(key)) throw new Error("Duplicate JSON object key.");
      keys.add(key);
    }
  }
  return value;
}
