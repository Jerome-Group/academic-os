import { createHash } from "node:crypto";
import { posix } from "node:path";
import { approvedPublicationLineHashes } from "./approved-publication-line-hashes.js";

export interface PublicationCandidate {
  path: string;
  contents: string;
}

export interface PublicationBoundaryViolation {
  path: string;
  kind: "academic-content" | "private-state" | "credential";
}

const courseworkBearingExtensions = new Set([
  ".doc",
  ".docx",
  ".heic",
  ".ipynb",
  ".jpeg",
  ".jpg",
  ".key",
  ".m4a",
  ".mov",
  ".mp3",
  ".mp4",
  ".numbers",
  ".pages",
  ".pdf",
  ".png",
  ".ppt",
  ".pptx",
  ".tex",
  ".xls",
  ".xlsx",
]);
const academicTextExtensions = new Set([
  ".ipynb",
  ".md",
  ".py",
  ".tex",
  ".ts",
  ".txt",
]);
const distributedCheatsheetAssets = new Set([
  "skills/cheatsheet/assets/chatgpt-logo.tex",
  "skills/cheatsheet/assets/mathematics-cheatsheet-authoring.tex",
  "skills/cheatsheet/assets/mathematics-cheatsheet-finals-specimen.tex",
  "skills/cheatsheet/assets/mathematics-cheatsheet-finals.tex",
  "skills/cheatsheet/assets/mathematics-cheatsheet-preamble.tex",
]);
const seedSourceTemplatePath =
  /^seed-templates\/(?:[^/]+\/)*[^/]+\.template\.[^/.]+$/u;
const allowedSyntheticArtifacts = new Set([
  "docs/examples/mathematics-cheatsheet.pdf",
]);
const privateStatePath =
  /(?:^|\/)(?:observations|journals|reports|academic-os-state|drive-api-responses|calendar-provider-responses)(?:\/|$)|^calendar\/|\.calendar-provider-response\.json$/u;
const credentialPath =
  /(?:^|\/)(?:\.env(?:\..+)?|credentials\.json|[^/]*\.credentials\.json|client_secret[^/]*\.json|application_default_credentials\.json)$/u;
const credentialContents =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bAIza[0-9A-Za-z_-]{35}\b|\bgh[pousr]_[0-9A-Za-z]{30,}\b|\bAKIA[0-9A-Z]{16}\b/u;

export function findPublicationBoundaryViolations(
  candidates: PublicationCandidate[],
): PublicationBoundaryViolation[] {
  const violations: PublicationBoundaryViolation[] = [];
  for (const { path, contents } of candidates) {
    if (isAcademicPath(path) || containsAcademicText(path, contents)) {
      violations.push({ path, kind: "academic-content" });
    }
    if (privateStatePath.test(path)) {
      violations.push({ path, kind: "private-state" });
    }
    if (credentialPath.test(path) || credentialContents.test(contents)) {
      violations.push({ path, kind: "credential" });
    }
  }
  return violations;
}

function isAcademicPath(path: string): boolean {
  return (
    !allowedSyntheticArtifacts.has(path) &&
    (isAcademicDirectory(path) ||
      (!isInspectableSeedTemplate(path) && namesCourseworkFile(path)))
  );
}

function isInspectableSeedTemplate(path: string): boolean {
  return (
    (seedSourceTemplatePath.test(path) ||
      distributedCheatsheetAssets.has(path)) &&
    academicTextExtensions.has(posix.extname(path).toLowerCase())
  );
}

function isAcademicDirectory(path: string): boolean {
  return path
    .split("/")
    .some(
      (segment) =>
        segment.toLowerCase() === "modules" ||
        /^Y[0-9]S[0-9]$/u.test(segment) ||
        /^(?:CC|MH)[0-9]{4}$/u.test(segment),
    );
}

function namesCourseworkFile(path: string): boolean {
  return (
    isAcademicTextFilename(posix.basename(path)) ||
    courseworkBearingExtensions.has(posix.extname(path).toLowerCase())
  );
}

function isAcademicTextFilename(filename: string): boolean {
  return /^(?:notes|course[-_ ]?notes|study[-_ ]?guide|proofs?|exercises?|lecture[^/]*|tutorial[^/]*|assignment[^/]*|quiz[^/]*|midterm[^/]*|final[^/]*|labs?|projects?[^/]*)\.(?:md|txt|tex|ipynb)$/iu.test(
    filename,
  );
}

function containsAcademicText(path: string, contents: string): boolean {
  if (!academicTextExtensions.has(posix.extname(path).toLowerCase())) {
    return false;
  }
  const text = withoutApprovedPublicationLines(path, contents);
  return (
    /\b(?:week|lecture|tutorial|assignment|quiz|midterm|final|lab|project|exercise|problem set|study guide)\s*(?:0?[1-9]|[1-9][0-9])\b/iu.test(
      text,
    ) ||
    /^(?:#{1,6}|\/\/|%)\s*(?:course notes|study guide|proof|theorem|exercise|lab|project(?!\s+controls\b))\b/imu.test(
      text,
    ) ||
    /(?:\b[A-Z]{2,4}[0-9]{4}[A-Z]?\b[^\r\n]{0,160}\b(?:week|lecture|tutorial|assignment|quiz|midterm|final|lab|project|proof|theorem|exercise|problem set|study guide|course notes)\b|\b(?:week|lecture|tutorial|assignment|quiz|midterm|final|lab|project|proof|theorem|exercise|problem set|study guide|course notes)\b[^\r\n]{0,160}\b[A-Z]{2,4}[0-9]{4}[A-Z]?\b)/iu.test(
      text,
    )
  );
}

function withoutApprovedPublicationLines(
  path: string,
  contents: string,
): string {
  if (!Object.hasOwn(approvedPublicationLineHashes, path)) return contents;
  const remaining = [...(approvedPublicationLineHashes[path] ?? [])];
  return contents
    .split("\n")
    .map((line) => {
      const hash = createHash("sha256").update(line).digest("hex");
      const allowed = remaining.indexOf(hash);
      if (allowed === -1) return line;
      remaining.splice(allowed, 1);
      return "";
    })
    .join("\n");
}
