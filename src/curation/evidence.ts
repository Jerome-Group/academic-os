import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { promisify } from "node:util";
import type { Edition } from "../imports/records.js";
import { readNoFollow, resolveSafeFile } from "../mounted/read-safe-file.js";
import type { Packet } from "./classify.js";
import { unnumberedSourcePath } from "./unnumbered-source-path.js";

const run = promisify(execFile);
async function tool(binary: string, args: string[]) {
  return (
    await run(binary, args, {
      timeout: 30000,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, OMP_THREAD_LIMIT: "1" },
    })
  ).stdout;
}

export async function excerpt(
  path: string,
  directory: string,
  layout: boolean | "exam-cover" = false,
) {
  const examCover = layout === "exam-cover";
  const ext = extname(path).toLowerCase();
  if (ext === ".zip") {
    const listing = await tool("/usr/bin/unzip", ["-Z1", path]);
    const members = listing
      .split(/\r?\n/u)
      .filter(
        (name) =>
          name &&
          !name.endsWith("/") &&
          !name.startsWith("__MACOSX/") &&
          basename(name) !== ".DS_Store",
      );
    if (
      members.some((name) =>
        /\b(?:students? list|attendance|class list|seating plan|roster|grades?|marks list|results? list|individual feedback|student id|matriculation number)\b/iu.test(
          name.replace(/[_-]/gu, " "),
        ),
      )
    )
      throw new Error(
        "Possible personal records in archive. Check the member list privately.",
      );
    if (
      members.some((name) =>
        /(?:solution|answer|worked|hint|(?:^|[^a-z])sol(?:[^a-z]|$))/iu.test(
          name,
        ),
      )
    )
      throw new Error(
        "Check the archive's worked material before filing it with learner-facing files.",
      );
    if (!members.length) return "";
    return `ZIP directory (${members.length} files, names only): ${members.join(", ")}`;
  }
  if ([".docx", ".pptx", ".xlsx"].includes(ext)) {
    const pattern = {
      ".pptx": "ppt/slides/slide*.xml",
      ".docx": "word/document.xml",
      ".xlsx": "xl/sharedStrings.xml",
    }[ext];
    if (pattern)
      return (await tool("/usr/bin/unzip", ["-p", path, pattern])).replace(
        /<[^>]*>/gu,
        " ",
      );
  }
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  let prefix: Buffer;
  try {
    if (!(await file.stat()).isFile())
      throw new Error("Expected a regular attachment.");
    const bytes = Buffer.alloc(ext === ".pdf" ? 2 ** 20 : 8192);
    prefix = bytes.subarray(0, (await file.read(bytes)).bytesRead);
  } finally {
    await file.close();
  }
  if (ext === ".pdf") {
    const ink = /\/(?:InkList|Ink|FreeText|Highlight)\b/u.test(
      prefix.toString("latin1"),
    );
    let body = await tool("/opt/homebrew/bin/pdftotext", [
      ...(layout ? ["-layout"] : []),
      "-f",
      "1",
      "-l",
      "1",
      path,
      "-",
    ]).catch(() => "");
    if (
      (examCover && !/\bexamination\b/iu.test(body)) ||
      (body.match(/[a-zA-Z]{3,}/gu) ?? []).length < 5 ||
      (body.match(/\P{ASCII}/gu)?.length ?? 0) > body.length / 3
    ) {
      const tmp = await mkdtemp(join(directory, "ocr-"));
      try {
        const page = join(tmp, "page");
        await tool("/opt/homebrew/bin/pdftoppm", [
          "-singlefile",
          "-scale-to",
          examCover ? "2100" : "1640",
          "-png",
          path,
          page,
        ]);
        body = await tool("/opt/homebrew/bin/tesseract", [
          `${page}.png`,
          "stdout",
          ...(examCover ? ["-l", "eng", "--psm", "6"] : []),
        ]);
      } finally {
        await rm(tmp, { recursive: true, force: true });
      }
    }
    return (ink ? "PDF contains ink or annotation objects. " : "") + body;
  }
  if ([".png", ".jpg", ".jpeg"].includes(ext))
    return tool("/opt/homebrew/bin/tesseract", [path, "stdout"]);
  if (
    ![
      ".md",
      ".txt",
      ".r",
      ".py",
      ".csv",
      ".tsv",
      ".tex",
      ".html",
      ".m",
    ].includes(ext)
  )
    return "";
  const text = prefix.toString();
  return ext === ".csv" || ext === ".tsv"
    ? (text.split(/\r?\n/u)[0] ?? "")
    : text;
}

function clean(text: string, limit = 1800) {
  return text
    .replace(/\[[^\]]+\]\(https?:\/\/[^)]+\)/giu, " ")
    .replace(/\[Upstream course\]\([^)]+\)/giu, "")
    .replace(
      /https?:\/\/\S+|[\w.+-]+@[\w.-]+|\b[UGFS]\d{7}[a-z]?|(?:pass(?:word|code)|access code|meeting ID)\s*[:_ ]*\S+|[a-f0-9]{40,}/giu,
      "[redacted]",
    )
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, limit);
}

type Precedent = NonNullable<Packet["items"][number]["precedents"]>[number];

function titleWords(name: string) {
  return basename(name, extname(name))
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter(
      (word) =>
        /^[a-z]{4,}$/u.test(word) &&
        !/^(?:with|from|pack|file|copy)$/u.test(word),
    );
}

export async function evidence(
  root: string,
  directory: string,
  e: Edition,
  id: string,
  entries: Edition[],
  history: string[],
  precedents: Precedent[],
): Promise<Packet["items"][number]> {
  const path = await resolveSafeFile(
    root,
    e.relativePath.split("/"),
    "Source material",
  );
  const name = clean(unnumberedSourcePath(e.relativePath));
  if (
    e.kind === "attachment" &&
    /(?:attendance|class list|seating plan|student list|results? list|individual feedback|grades?\b|marks list)/iu.test(
      name,
    )
  )
    throw new Error(
      "Possible personal records. Keep private until the document type is confirmed.",
    );
  const raw =
    e.kind === "attachment"
      ? await excerpt(path, directory)
      : await readNoFollow(path, 4 * 1024 * 1024);
  const topic =
    (e.kind === "announcement" &&
      /^#\s*(?:Examiner[’\x27]s Report|Exam Feedback)\b/iu.test(raw)) ||
    (e.kind === "page" &&
      /\[Instructor topic\]\(https:\/\/ntulearn\.ntu\.edu\.sg\/ultra\/courses\/[a-z0-9_-]+\/discussion\/[a-z0-9_-]+\)/iu.test(
        raw,
      ));
  const body = clean(raw, topic || e.kind === "attachment" ? 1800 : raw.length);
  if (
    e.kind === "attachment" &&
    (!body ||
      /(?:matriculation number|student id|mark\s+name\s+grade)/iu.test(body))
  )
    throw new Error(
      "No safe readable excerpt. Inspect the original and confirm its purpose.",
    );
  const assessment = basename(name).match(
    /(?:^|\W)(test|quiz|assignment)[\s_#-]*0*(\d{1,2})(?!\d)/iu,
  );
  if (e.kind === "attachment" && assessment) {
    const context = new RegExp(
      `\\b${assessment[1]}[\\s_#-]*0*${assessment[2]}(?!\\d)`,
      "iu",
    );
    for (const post of entries
      .filter(
        (p) =>
          p.kind === "announcement" &&
          context.test(p.relativePath) &&
          /\b(?:coverage|scope|topic|topics|tested|chapters|syllabus|covered|material)\b/iu.test(
            p.relativePath,
          ),
      )
      .slice(-3)) {
      const page = await resolveSafeFile(
        root,
        post.relativePath.split("/"),
        "Assessment scope",
      );
      const note = clean(await excerpt(page, directory)).slice(0, 560);
      if (
        !/\b(?:roster|seating|results?|scores?|marks?|student list)\b/iu.test(
          note,
        )
      )
        history.push(note);
    }
  }
  const nearby = entries
    .filter(
      (other) =>
        other !== e &&
        dirname(other.relativePath) === dirname(e.relativePath) &&
        !/\b(?:students?|roster|marks?|grade|seating|results?)\b/iu.test(
          other.relativePath,
        ),
    )
    .slice(0, 6)
    .map((other) => clean(basename(unnumberedSourcePath(other.relativePath))));
  const words = new Set(titleWords(name));
  const relevant = precedents
    .map((item) => ({
      item,
      overlap: new Set(titleWords(item.name).filter((word) => words.has(word)))
        .size,
    }))
    .filter(({ overlap }) => overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .slice(0, 3)
    .map(({ item }) => ({
      name: clean(item.name, 160),
      destination: clean(item.destination, 240),
    }));
  return {
    id,
    name,
    kind: topic ? "instructor-topic" : e.kind,
    body,
    duplicates: entries
      .filter(
        (other) =>
          other.sha256 === e.sha256 && other.relativePath !== e.relativePath,
      )
      .map((other) => clean(unnumberedSourcePath(other.relativePath), 240)),
    nearby,
    history,
    ...(relevant.length ? { precedents: relevant } : {}),
  };
}
