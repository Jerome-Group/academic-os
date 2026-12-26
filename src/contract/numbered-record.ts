export function numberedRecordId(name: string): string | undefined {
  return /^(\d+)-[^/]+\.md$/iu.exec(name)?.[1];
}

export function recordNumberKey(value: string): string {
  return value.replace(/^0+(?=\d)/u, "");
}
