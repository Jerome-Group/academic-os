import { basename, dirname, extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { sha256 } from "../checksum.js";
import { galleryWeekPaths } from "../contract/media-gallery.js";
import type { VerifiedSite } from "../imports/observe.js";
import { editionKey } from "../imports/records.js";
import {
  independentFile,
  readNoFollow,
  resolveSafeFile,
} from "../mounted/read-safe-file.js";
import { optionalLstat } from "../mounted/seed-file.js";
import type { WeeklyLessons } from "./gallery.js";
import {
  finishExchange,
  type Publisher,
  replaceText,
  stageExclusive,
} from "./publication.js";
import type { Resolution } from "./records.js";
import { unnumberedSourcePath } from "./unnumbered-source-path.js";

const escapeHtml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const compare = (left: string, right: string) =>
  left.localeCompare(right, "en", { numeric: true });
const link = (url: string, title: string, note = "") =>
  `<li><a href="${escapeHtml(url)}">${escapeHtml(title)}${note ? `<small>${escapeHtml(note)}</small>` : ""}</a></li>`;
const local = (path: string) =>
  path.split("/").map(encodeURIComponent).join("/");
const heading = (id: string, title: string, count: number) =>
  `<h2 id="${id}">${title} <span>${count}</span></h2>`;

async function keepLocalLessons(
  root: string,
  page: string,
  lessons: WeeklyLessons,
) {
  const missing: string[] = [];
  const transcripts = new Set<string>();
  for (const links of lessons.values())
    if (links?.text) transcripts.add(links.text);
  for (const [, encoded] of page.matchAll(
    /<li(?: class="lesson")?><a(?: class="title")? href="(Media%20Gallery\/Week%20\d+\/[^"/]+\.(?:md|txt))"/gu,
  )) {
    if (!encoded) continue;
    let path: string;
    try {
      path = decodeURIComponent(encoded);
    } catch {
      continue;
    }
    if (lessons.has(path) || transcripts.has(path)) continue;
    const parts = path.split("/");
    if (
      parts.length !== 3 ||
      !galleryWeekPaths.includes(dirname(path)) ||
      !basename(path).startsWith(`${basename(root)}-`) ||
      !/^\d{4}-\d\d-\d\d-[\p{L}\p{N}][\p{L}\p{M}\p{N} &'’(),+_.-]*\.(md|txt)$/u.test(
        basename(path).slice(basename(root).length + 1),
      ) ||
      local(path) !== encoded
    )
      continue;
    missing.push(path);
    try {
      await independentFile(await resolveSafeFile(root, parts, "Saved lesson"));
    } catch {
      continue;
    }
    lessons.set(path, null);
  }
  return missing;
}

function weekNavigation(code: string, lessons: WeeklyLessons) {
  const jumps: string[] = [];
  const sections: string[] = [];
  const ordered = [...lessons].sort(([a], [b]) => compare(a, b));
  for (const [folder, rows] of Map.groupBy(ordered, ([path]) =>
    dirname(path),
  )) {
    const week = basename(folder);
    const id = week.toLowerCase().replace(" ", "-");
    jumps.push(`<a href="#${id}">${week}</a>`);
    const items = rows.map(([path, links], index) => {
      const titleId = `${id}-lesson-${index + 1}`;
      const stem = basename(path, extname(path)).slice(code.length + 1);
      const date = stem.slice(0, 10);
      const purpose = stem.slice(11);
      const title = links?.topic ?? purpose;
      const when = !links
        ? `Local copy · saved as ${date} · media unverified`
        : links.estimated
          ? `${date} · teaching Monday, recording date unknown`
          : `${date} · Singapore`;
      const text = links?.text
        ? `<a href="${escapeHtml(local(links.text))}" aria-describedby="${titleId}">Plain text</a>`
        : "";
      const video = links
        ? `<a href="${escapeHtml(links.video)}" aria-describedby="${titleId}">Play recording</a>`
        : "";
      return `<li class="lesson"><a class="title" href="${escapeHtml(local(path))}" id="${titleId}">${escapeHtml(title)}<span>${escapeHtml(links?.topic ? `${purpose} · ${when}` : when)}</span></a>${text}${video}</li>`;
    });
    sections.push(
      `<section><h3 id="${id}">${week}</h3><ul>${items.join("\n")}</ul></section>`,
    );
  }
  return {
    jumps: jumps.length
      ? `<nav aria-label="Jump to a teaching week">${jumps.join("")}</nav>`
      : "",
    body: sections.length
      ? `<section>${heading("weeks", "Weekly lessons", lessons.size)}<p>Media links were checked at filing. Playback needs the mounted library.</p>${sections.join("\n")}</section>`
      : "",
  };
}

const lessonStyle = `.lesson{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap;padding:10px 0}.lesson a{display:block;padding:4px 0;text-decoration:underline}.lesson .title{overflow-wrap:anywhere;flex:1 1 280px;font-weight:600}.lesson span{display:block;color:#465b58;font-weight:400;margin-top:4px}h3{margin-bottom:6px}h3:target{color:#075849;background:#d8eee6;padding:6px}a:focus-visible{outline:3px solid #8b361d;outline-offset:3px}\n`;

function coursePage(
  site: VerifiedSite,
  choices: ReadonlyMap<string, Resolution>,
  files: readonly string[],
  lessons: WeeklyLessons,
  definition: string,
  recordings?: string,
) {
  const {
    route: { target, course },
  } = site;
  const notices: string[] = [],
    originals: string[] = [];
  for (const item of site.entries.toSorted((a, b) =>
    compare(a.relativePath, b.relativePath),
  )) {
    const choice = choices.get(editionKey(course.siteId, item));
    const title = unnumberedSourcePath(item.relativePath);
    const source = pathToFileURL(
      join(course.destination, item.relativePath),
    ).href;
    if (choice?.decision === "notice")
      notices.push(
        `<details><summary>${escapeHtml(basename(title, ".md"))}</summary><p>${escapeHtml(choice.evidence)}</p><a href="${escapeHtml(source)}">Read original on Mac</a></details>`,
      );
    originals.push(link(source, title));
  }
  const courseFiles = [...new Set(files)].sort(compare);
  const groups = Map.groupBy(
    courseFiles,
    (f) => f.split("/")[0] ?? "Materials",
  );
  const sections = [...groups].map(([folder, paths], i) => {
    const rows = paths.map((path) => {
      const name = basename(path),
        suffix = extname(path);
      return link(
        local(path),
        name
          .slice(basename(target).length + 1, -suffix.length)
          .replaceAll("_", " "),
        suffix.slice(1).toUpperCase(),
      );
    });
    return { title: folder.replace(/^\d+ /u, ""), id: `area-${i}`, rows };
  });
  const gallery = weekNavigation(basename(target), lessons);
  const group = (id: string, title: string, rows: string[]) =>
    rows.length
      ? `<section>${heading(id, title, rows.length)}<ul>${rows.join("\n")}</ul></section>`
      : "";
  const id = escapeHtml(course.key);
  const { module, offering } = JSON.parse(definition);
  const title = escapeHtml(module.title ?? course.key);
  const linkGroups = sections
    .map(
      (s) =>
        `<a href="#${s.id}">${escapeHtml(s.title)} <small>${s.rows.length}</small></a>`,
    )
    .join("");
  const study = sections
    .map((s) => group(s.id, escapeHtml(s.title), s.rows))
    .join("\n");
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${id} · NTULearn</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:clamp(18px,5vw,52px);max-width:990px;font:16px/1.5 -apple-system,BlinkMacSystemFont,Arial,sans-serif;background:#f8f8f5;color:#172f32;overflow-wrap:anywhere}
header{border-top:5px solid #15604f;padding-top:18px}b,small,span{font-size:13px;font-weight:600;color:#46645d}b{letter-spacing:.09em;text-transform:uppercase}h1{font-weight:600;margin:8px 0;font-size:clamp(34px,6vw,56px);line-height:1.15;letter-spacing:-.04em}
h2{margin:0 0 .4em;font-size:23px;letter-spacing:-.02em}h2 span{margin-left:6px}section{margin-top:36px}p{max-width:68ch;margin:.6em 0;color:#465b58}nav{display:flex;gap:.6em 1.3em;flex-wrap:wrap;margin:22px 0}
a{color:#075849;text-underline-offset:.2em}a:hover,summary:hover{color:#8b361d}ul{padding:0;list-style:none;margin:0}li,details{border-top:1px solid #d4ded8}li a,summary{display:flex;gap:12px;justify-content:space-between;align-items:baseline;padding:10px 0;text-decoration:none;font-weight:500}small{white-space:nowrap}summary{cursor:pointer}summary:after{content:"+"}details[open]>summary:after{content:"−"}details[open]{padding-bottom:14px}li a:hover{text-decoration:underline}details p{margin-top:0;white-space:pre-line}
${gallery.body ? lessonStyle : ""}</style>
<header><b>NTULearn · ${id} · AY${escapeHtml(offering.academic_year)} · Semester ${escapeHtml(String(offering.semester))}</b><h1>${title}</h1>
<p>Open study files beside this page. Keep the module together when copying it. Original files and videos open on the Mac with the private library mounted.</p>
<nav>${linkGroups}${gallery.body ? '<a href="#weeks">Weekly lessons</a>' : ""}${notices.length ? '<a href="#updates">Notices</a>' : ""}<a href="#sources">Originals</a>${recordings ? `<a href="${escapeHtml(recordings)}">Recordings on Mac</a>` : ""}</nav>${gallery.jumps}</header>
<main>${study}${gallery.body}
${notices.length ? `<section>${heading("updates", "Notices", notices.length)}<p>Saved excerpts from this offering. Check the original before acting on a date.</p>${notices.reverse().join("\n")}</section>` : ""}
<section>${heading("sources", "Originals on Mac", originals.length)}<details><summary>Browse the private source files</summary><ul>${originals.join("\n")}</ul></details></section></main></html>
`;
}

export async function publishCoursePage(
  site: VerifiedSite,
  choices: ReadonlyMap<string, Resolution>,
  files: readonly string[],
  lessons: WeeklyLessons,
  definition: string,
  publisher: Publisher,
  preview: boolean,
) {
  const { course, destination: role, root, singleSite } = site.route;
  const label =
    singleSite ||
    course.key === basename(root) ||
    /^(?:lec|primary|lecture)$/iu.test(role)
      ? ""
      : /^(?:tut|tutorial)$/iu.test(role)
        ? " Tutorial"
        : ` ${course.siteId.slice(0, 10)}`;
  const name = `NTULearn${label}.html`;
  const path = join(root, name);
  const gallery = "Recordings.html";
  const recordings = (await optionalLstat(join(course.destination, gallery)))
    ? pathToFileURL(
        await resolveSafeFile(course.destination, [gallery], "Recording list"),
      ).href
    : undefined;
  const marker = `<!-- Academic OS ${course.siteId} `;
  const seal = (body: string) => `${marker}${sha256(body)} -->\n${body}`;
  const read = () => readNoFollow(path, 16 * 1024 * 1024);
  const previous = await optionalLstat(path);
  if (previous) await independentFile(path);
  const before = previous ? await read() : undefined;
  const owned = (text: string) =>
    seal(text.slice(text.indexOf("\n") + 1)) === text;
  if (before !== undefined && !owned(before))
    throw new Error(
      `Preserved ${name}. Move the edited or unrelated file aside before regenerating it.`,
    );
  const missing = before ? await keepLocalLessons(root, before, lessons) : [];
  if (site.route.weekly !== undefined && missing.length)
    return { name, missing, changed: false };
  if (lessons.size) await site.route.weekly?.confirm();
  const data = seal(
    coursePage(site, choices, files, lessons, definition, recordings),
  );
  if (before === data) {
    if (!preview) await site.route.confirm();
    return {
      name,
      missing,
      changed: await finishExchange(path, data, owned, preview),
    };
  }
  if (!preview) {
    await site.route.confirm();
    if (before !== undefined) await replaceText(publisher, path, before, data);
    else
      await stageExclusive(
        publisher,
        path,
        (f) => f.writeFile(data),
        async (tmp) => {
          if ((await readNoFollow(tmp)) !== data)
            throw new Error("Incomplete course index.");
        },
      );
    if ((await read()) !== data)
      throw new Error("Check the changed course index and retry.");
  }
  return { name, missing, changed: true };
}
