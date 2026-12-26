const assignmentOrigins = new Set([
  "https://chat.google.com",
  "https://docs.google.com",
  "https://drive.google.com",
  "https://mail.google.com",
]);

const accessParameter =
  /^(?:auth|code|key|session|sig)$|authorization|credential|password|resourcekey|secret|sessionid|signature|token|apikey/iu;

export function hasCredentialShapedTaskText(value: string): boolean {
  return /(?:-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|\bBearer [A-Za-z0-9._~-]{12,}|\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}|\bya29\.[A-Za-z0-9._~-]{12,}|\bsk-(?:proj-)?[A-Za-z0-9_-]{20,})/u.test(
    value,
  );
}

export function safeTaskAssignmentLink(value: string): string | undefined {
  if (!value.startsWith("https://") || /[\s\p{Cc}\\]/u.test(value)) return;
  const url = URL.parse(value);
  if (
    url === null ||
    !assignmentOrigins.has(url.origin) ||
    url.username ||
    url.password
  )
    return;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return;
  }
  if (/\p{Cc}/u.test(decoded) || hasCredentialShapedTaskText(decoded)) return;
  const fragment = url.hash.slice(1);
  const fragmentParams = new URLSearchParams(
    fragment.slice(fragment.indexOf("?") + 1),
  );
  for (const key of [...url.searchParams.keys(), ...fragmentParams.keys()]) {
    if (accessParameter.test(key.replace(/[^a-z0-9]/giu, ""))) return;
  }
  return value;
}
