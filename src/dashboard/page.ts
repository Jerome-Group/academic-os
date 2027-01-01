import { monday } from "../curation/reader.js";
import type { recordings } from "./activity.js";
import type { ReviewRow } from "./corrections.js";
import type { Observation, State } from "./observation.js";
import type { Resources } from "./resources.js";
import type { RunView } from "./runs.js";
import type { Archive, Semester } from "./semester.js";
import type { Dashboard } from "./snapshot.js";
import { initial, money, usageHref, usagePanel } from "./usage-panel.js";

const labels: Record<State, string> = {
  complete: "Checked",
  current: "Current",
  processed: "Processed",
  ready: "Ready",
  empty: "Empty",
  locked: "Locked",
  pending: "Waiting",
  disabled: "Off",
  login: "Sign in",
  refused: "No access",
  failed: "Failed",
  review: "Review",
  overdue: "Overdue",
  unknown: "Unknown",
};
const date = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Singapore",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const show = (value: string | null) =>
  value ? date.format(new Date(value)) : "No record";
const number = (n: number) => n.toLocaleString("en-US");
const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
function text(value: string) {
  return value.replace(/[&<>"']/gu, (s) => entities[s] ?? "");
}
const icons = {
  film: "M3 5h13v14H3z M16 10l5-3v10l-5-3",
  file: "M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6m-6 4h4",
  folder: "M2 6h8l2 2h10v12H2z M2 11h20",
  server: "M3 4h18v6H3z M3 14h18v6H3z M7 7h1m-1 10h1",
  book: "M3 5c3-1 6 0 9 2 3-2 6-3 9-2v14c-3-1-6 0-9 2-3-2-6-3-9-2Z M12 7v14",
  refresh: "M20 10a8 8 0 1 0-2 7 M20 4v6h-6",
  arrow: "m7 10 5 5 5-5",
  pass: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M7 12l3 3 7-7",
  attention: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M12 7v6m0 4v.1",
};
function icon(key: keyof typeof icons) {
  return `<svg class="${key}" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${icons[key]}"/></svg>`;
}
function badge(row: Observation) {
  return `<span class="badge ${row.level}">${labels[row.state]}</span>`;
}
function detail(label: string, row: Observation) {
  return `<div><b>${label}</b><p>${text(row.detail)}</p><small>Observed · ${show(row.observedAt)} · Last success · ${show(row.lastSuccess)}</small></div>`;
}
const channels = [
  ["material", "Daily pull"],
  ["filing", "Filing"],
  ["videos", "Weekly videos"],
] as const;
function alerts(d: Dashboard) {
  const actions = new Map<string, string[]>();
  function record(name: string, channel: string, row: Observation) {
    if (row.level !== "action") return;
    const key = `<span>${channel}</span> ${badge(row)} <small>${show(row.observedAt)} · Last success · ${show(row.lastSuccess)}</small><p>${text(row.detail)}</p>`;
    const group = actions.get(key) ?? [];
    if (name) group.push(name);
    actions.set(key, group);
  }
  for (const s of d.services) record("", s.name, s.status);
  for (const row of d.routes)
    for (const [key, title] of channels)
      record(`${row.name} ${row.role}`, title, row[key]);
  const empty = d.routes.filter((r) => r.material.state === "empty").length;
  const locked = d.routes.filter((r) => r.material.state === "locked").length;
  const pending = d.routes.filter((r) => r.filing.state === "pending").length;
  const waiting = [empty && `${empty} empty`, locked && `${locked} locked`]
    .filter(Boolean)
    .join(" · ");
  const lead = actions.size
    ? `${actions.size} ${actions.size === 1 ? "item needs" : "items need"} attention`
    : "No action needed";
  return `<section class="alert ${actions.size ? "warning" : ""}" aria-labelledby="alert"><div>${icon(actions.size ? "attention" : "pass")}<div><h2 id="alert">${lead}</h2>
 <p>${d.targetCount} targets · ${d.routes.length} sites${waiting ? ` · ${waiting}` : ""}${pending ? ` · ${pending} waiting for filing` : ""}</p></div></div>
 ${actions.size ? `<ul>${[...actions].map(([key, names]) => `<li>${names.length ? `<strong>${text(names.join(", "))}</strong>` : ""}${key}</li>`).join("")}</ul>` : ""}</section>`;
}
function accessPanel(d: Dashboard, run?: RunView, access = run?.access) {
  const checks = d.routes
    .flatMap((r) => [r.material, r.videos])
    .filter(
      (r) =>
        r.observedAt &&
        ["login", "complete", "empty", "locked"].includes(r.state),
    );
  const latest = checks
    .map((r) => r.observedAt)
    .sort()
    .at(-1);
  const manual = access && access.at >= (latest ?? "") ? access : undefined;
  const needsLogin =
    manual?.login ??
    checks.some((r) => r.observedAt === latest && r.state === "login");
  const label = needsLogin
    ? "Sign in again"
    : manual || latest
      ? "Access observed"
      : "Access unknown";
  const action = run?.signIn;
  const help = action
    ? `<div class="run-row"><p>${text(action.message)} When Courses appears, press Enter in Terminal. Retry a module to check access.</p>${button(action.ticket, "Start sign-in")}</div>`
    : '<p>Use <a href="/run">Run now</a> on the private HTTPS dashboard to start sign-in on the Mini. Or run <code>ntulearn login</code> there. Press Enter in Terminal when Courses appears.</p>';
  return `<details class="panel session" ${needsLogin || action ? "open" : ""}><summary><b>NTULearn</b><span class="badge ${needsLogin ? "action" : manual || latest ? "good" : "waiting"}">${label}</span><small>${manual ? "Manual" : "Scheduled"} check · ${show(manual?.at ?? latest ?? null)}</small>${icon("arrow")}</summary><div class="details">${help}</div></details>`;
}
type Gallery = Awaited<ReturnType<typeof recordings>> | null;
function visible(row: ReviewRow) {
  return row.status !== "Source only" && row.status !== "Notice";
}
function overview(d: Dashboard, rows: ReviewRow[], gallery: Gallery) {
  const latest = rows
    .filter(
      (r) =>
        r.folder &&
        r.at &&
        r.anchor &&
        visible(r) &&
        r.status !== "Unavailable",
    )
    .sort(
      (a, b) =>
        (b.at ?? "").localeCompare(a.at ?? "") ||
        a.module.localeCompare(b.module) ||
        a.title.localeCompare(b.title),
    )
    .slice(0, 6);
  const files = latest
    .map(
      (r) =>
        `<a class="entry" href="/filing#${text(r.anchor ?? "")}"><span class="glyph">${icon("file")}</span><span title="${text(r.title)}"><b>${text(r.title.replaceAll("_", " "))}</b><small>${text(r.module)} · ${show(r.at ?? null)} · ${text(r.folder ?? "")}</small></span>${fileStatus(r.status ?? "Filed")}</a>`,
    )
    .join("");
  const videos = gallery?.latest
    .map(
      (r) =>
        `<details><summary class="entry"><span class="glyph">${icon("film")}</span><span><b>${text(r.module)} · ${text(r.purpose)}${r.part > 1 ? " · Part " + r.part : ""}</b><small>${r.date} · Week ${r.week}</small></span>${fileStatus(r.filed ? "Filed" : "Awaiting filing")}${icon("arrow")}</summary><div class="details"><b>${text(r.title)}</b><p>${text(r.purpose)} · Part ${r.part} · ${text(r.module)}</p><small>Lesson date ${r.date} · Week ${r.week} · ${r.filed ? "Filed transcript" : "Transcript pending"}</small></div></details>`,
    )
    .join("");
  const modules = gallery?.modules ?? [];
  const total = modules.reduce((n, r) => n + r.total, 0);
  const filed = modules.reduce((n, r) => n + r.filed, 0);
  const bars = modules
    .slice(0, 6)
    .map(
      (r) =>
        `<div class="volume"><span>${text(r.module)}</span><svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect width="${(100 * r.total) / (modules[0]?.total || 1)}" height="8" rx="2"/><rect width="${(100 * r.filed) / (modules[0]?.total || 1)}" height="8" rx="2"/></svg><b>${r.filed}/${r.total}</b></div>`,
    )
    .join("");
  const next = d.schedule
    .filter((r) => r.next)
    .sort((a, b) => (a.next ?? "").localeCompare(b.next ?? ""))
    .slice(0, 3);
  const agenda = next
    .map(
      (r) =>
        `<div><b>${text(r.title)}</b><small>${r.approximate ? "≈ " : ""}${show(r.next)}</small></div>`,
    )
    .join("");
  return `<div class="pulse"><section class="panel latest"><div class="heading"><h2>Latest files</h2><a href="/filing">All files →</a></div>${files || "<p>No current placements.</p>"}</section>
 <section class="panel gallery"><div class="heading"><h2>Latest videos</h2><small>By lesson date</small></div>${videos || (gallery ? "<p>No recorded lessons.</p>" : "<p>Gallery unavailable.</p>")}</section>
 <section class="panel breakdown"><div class="heading"><h2>Video archive</h2></div><small>${gallery ? filed + " / " + total + " filed · " + modules.length + " modules" + (gallery.partial ? " · Partial" : "") : "Unavailable"}</small>${bars}${modules.length > 6 ? "<small>Six largest modules</small>" : ""}<div class="heading"><h2>Up next</h2><a href="/schedule">Schedule →</a></div>${agenda || "<p>No verified upcoming runs.</p>"}</section></div>`;
}
function courses(d: Dashboard) {
  const filters = [
    ["all", "All", d.routes.length],
    ["action", "Action", d.routes.filter((r) => r.group === "action").length],
    [
      "waiting",
      "Waiting",
      d.routes.filter((r) => r.group === "waiting").length,
    ],
  ] as const;
  const filter = filters
    .map(
      ([id, title, n]) =>
        `<label><input type="radio" name="group" value="${id}" ${id === "all" ? "checked" : ""}><span>${title} ${n}</span></label>`,
    )
    .join("");
  const header = [
    ["Daily pull", d.dailyAt],
    ["Filing", d.filingAt],
    ["Weekly videos", d.weeklyAt],
  ] as const;
  const rows = d.routes
    .map(
      (r) =>
        `<details class="course ${r.group}"><summary class="line"><span class="target"><b>${text(r.name)}</b><small>${r.role}</small></span>${channels.map(([key, title]) => `<span><span class="sr">${title} </span>${badge(r[key])}</span>`).join("")}${icon("arrow")}</summary><div class="details">${channels.map(([key, title]) => detail(title, r[key])).join("")}</div></details>`,
    )
    .join("");
  return `<section class="courses panel" aria-labelledby="courses"><div class="heading"><h2 id="courses">Courses</h2><fieldset><legend class="sr">Filter sites</legend>${filter}</fieldset></div>
 <div class="line labels"><b>Target</b>${header.map(([name, at]) => `<div>${name}<small>${show(at)}</small></div>`).join("")}</div>
 ${rows}<p class="none">No matching sites.</p></section>`;
}
function services(d: Dashboard) {
  const totals = d.morning;
  const names = d.services
    .map(({ name, status }) => {
      const extra =
        name === "PYP mirror" && d.nextMirror
          ? `Next refresh ${show(d.nextMirror)}`
          : name === "Morning filing" && totals
            ? `${totals.covered} targets · ${totals.placed} placements · ${totals.lessons} lessons · ${totals.profiles} Profile updates · ${totals.readerCalls} reader calls`
            : "";
      return `<details><summary><span class="target"><b>${text(name)}</b><small>${show(status.observedAt)}</small></span>${badge(status)}${icon("arrow")}</summary><div class="details"><p>${text(status.detail)}</p>${extra ? `<p>${text(extra)}</p>` : ""}<small>Last success · ${show(status.lastSuccess)}</small></div></details>`;
    })
    .join("");
  return `<section class="panel services" aria-labelledby="services"><div class="heading"><h2 id="services">Services</h2></div>${names}</section>`;
}
type Total = Dashboard["periods"]["all"]["total"];
function operations(d: Dashboard, rows: ReviewRow[]) {
  const open = rows.filter((r) => r.status === "Needs review");
  const unavailable = rows.filter(
    (r) => !r.status || r.status === "Unavailable",
  ).length;
  const awaiting = rows.filter((r) => r.status === "Awaiting filing").length;
  const queued = rows.filter((r) => r.status === "Queued").length;
  const active = rows.filter((r) => r.status && r.status !== "Unavailable");
  const placed = active.filter((r) => r.folder);
  const current = d.services.filter((r) => r.status.level === "good").length;
  const siteCount = (k: (typeof channels)[number][0]) =>
    d.routes.filter((r) => r[k].level === "good").length;
  const cards = [
    ["Materials ready", siteCount("material"), d.routes.length, "#courses"],
    ["Filing current", siteCount("filing"), d.routes.length, "#courses"],
    ["Videos current", siteCount("videos"), d.routes.length, "#courses"],
    ["Services ready", current, d.services.length, "#services"],
    ["Files placed", placed.length, undefined, "/filing"],
    ["Needs review", open.length, undefined, "/filing"],
  ] as const;
  return `<div class="panel ribbon">${cards.map(([label, n, total, href], i) => `<a href="${href}"><span class="glyph">${icon((["book", "folder", "film", "server", "file", "attention"] as const)[i] ?? "file")}</span><b>${total === 0 ? "—" : n}${total ? `<small> / ${total}</small>` : ""}</b>${label}</a>`).join("")}</div>${open.length || queued || unavailable || awaiting ? `<a class="attention-link" href="/filing">Review filing · ${open.length} need review · ${queued} queued · ${awaiting} awaiting filing · ${unavailable} unavailable →</a>` : ""}`;
}
function filingReport(d: Dashboard, rows: ReviewRow[]) {
  const active = rows.filter((r) => r.status && r.status !== "Unavailable");
  const parts = (items: ReviewRow[]) => [
    items.filter((r) => r.folder).length,
    items.filter((r) => !r.folder && r.status === "Queued").length,
    items.filter((r) => !r.folder && r.status === "Needs review").length,
  ];
  const counts = parts(active);
  const names = ["Placed", "Queued", "Needs review", "Awaiting filing"];
  const segments = (items: ReviewRow[]) => {
    const values = parts(items);
    values.push(items.length - values.reduce((n, v) => n + v, 0));
    let x = 0;
    return `<svg class="segments" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${names.map((v, i) => v + " " + values[i]).join(", ")}">${values
      .map((v, i) => {
        const start = x;
        const w = (100 * v) / (items.length || 1);
        x += w;
        return `<rect class="seg${i}" x="${start}" width="${w}" height="10"><title>${names[i]} · ${v}</title></rect>`;
      })
      .join("")}</svg>`;
  };
  const groups = Map.groupBy(active, (r) => r.module);
  const modules = Array.from(groups).sort((a, b) => b[1].length - a[1].length);
  const folderCounts = Array.from(
    Map.groupBy(
      active.filter((r) => r.folder),
      (r) => r.folder?.split(" › ")[0] ?? "",
    ),
  ).sort((a, b) => b[1].length - a[1].length);
  const morning = d.morning;
  const chat = d.services.find((s) => s.name === "Chat history")?.status;
  return `<div class="report-head"><h2>Filing coverage</h2><small>Current collection · ${active.length} sources${rows.some((r) => !r.status || r.status === "Unavailable") ? " · Partial view" : ""}</small><a href="/filing">Browse files →</a></div>
 <div class="layout distribution"><section class="panel"><div class="legend">${names.map((n, i) => `<span><i class="seg${i}"></i>${n} <b>${counts[i] ?? active.length - counts.reduce((a, b) => a + b, 0)}</b></span>`).join("")}</div>
 ${modules.map(([name, items]) => `<a class="module-share" href="/filing#module-${encodeURIComponent(name)}"><b>${text(name)}</b>${segments(items)}<span>${items.filter((r) => r.folder).length} / ${items.length} placed</span></a>`).join("") || "<small>No active source records available.</small>"}
 <div class="destinations">${folderCounts.map(([name, items]) => `<span>${text(name.replace(/^\\d+ /u, ""))} <b>${items.length}</b></span>`).join("")}</div>
 <small>Placed includes files awaiting a change.</small></section>
 <section class="panel run-summary"><h3>Morning filing</h3><small>${show(d.filingAt)} SGT</small>
 ${
   morning
     ? `<div class="mini-facts">${[
         [morning.covered, "Targets"],
         [morning.placed, "New files"],
         [morning.readerCalls, "Calls"],
         [morning.lessons, "Lessons"],
         [morning.profiles, "Profiles"],
       ]
         .map(([v, label]) => `<span><b>${v}</b>${label}</span>`)
         .join("")}</div>`
     : "<p>No verified run.</p>"
 }
 ${chat ? `<div class="sync"><h3>Chat history ${badge(chat)}</h3><small>${show(chat.observedAt)} SGT</small><p>${text(chat.detail)}</p></div>` : ""}</section></div>`;
}
function performance(d: Dashboard, all = false) {
  const tabs = [
    ["today", "Today"],
    ["week", "Week"],
    ["month", "Month"],
    ["all", "All time"],
  ] as const;
  return `<section class="periods performance"><div class="report-head"><h2>Reader performance</h2><fieldset><legend class="sr">Reader period</legend>${tabs.map(([key, label]) => `<label><input type="radio" name="performance" value="${key}" ${key === (all ? "all" : "week") ? "checked" : ""}><span>${label}</span></label>`).join("")}</fieldset><a href="/usage">Usage →</a></div>${tabs.map(([key]) => `<div class="period ${key}">${outcomes(d, key)}</div>`).join("")}</section>`;
}
function outcomes(d: Dashboard, key: keyof Dashboard["periods"]) {
  const period = d.periods[key];
  const s = period.total;
  const resolved = s.successes + s.failures;
  const rate = resolved
    ? Math.round((1000 * s.successes) / resolved) / 10
    : null;
  const series = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(Date.parse(d.asOf) + 8 * 3600000 - (29 - i) * 86400000)
      .toISOString()
      .slice(0, 10);
    const rows = d.activity.filter((r) => r.date === day);
    const calls = rows.reduce((n, r) => n + r.calls, 0);
    const filing = rows
      .filter((r) => r.source === "Filing")
      .reduce((n, r) => n + r.calls, 0);
    return { day, calls, filing };
  });
  const peak = Math.max(1, ...series.map((r) => r.calls));
  const volume = series.reduce((n, r) => n + r.calls, 0);
  const activeDays = series.filter((r) => r.calls).length;
  const models = period.models
    .map(
      (m) =>
        `<div class="model-use"><b>${text(m.model)}</b><span>${number(m.calls)} calls</span><span>${m.measured ? number(m.input + m.output) : "—"} tokens</span><strong>${usd(m.estimatedUsd)}</strong><progress aria-label="${text(m.model)} call share" value="${m.calls}" max="${s.calls}"></progress></div>`,
    )
    .join("");
  const cost =
    s.estimatedUsd !== null && s.priced ? usd(s.estimatedUsd / s.priced) : "—";
  const tokens = s.input + s.output;
  const mix = tokens ? Math.round((100 * s.input) / tokens) : null;
  return `<small class="asof">${period.since ? "Since " + period.since + " SGT" : "All saved records"} · ${s.calls} calls · ${period.filing.calls} filing · ${period.media.calls} media${d.incomplete.length ? " · Partial data" : ""}</small>
 <div class="scorecards">
 <section class="panel"><h3>Call success</h3><div class="rate"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" pathLength="100"/><circle cx="22" cy="22" r="18" pathLength="100" stroke-dasharray="${rate ?? 0} 100"/></svg><div><b>${rate === null ? "—" : rate + "%"}</b><small>${s.successes} of ${resolved} resolved</small></div></div><small>${s.failures} failed · ${s.retries} ${s.retries === 1 ? "retry" : "retries"} · ${s.calls - resolved - s.prior} pending${s.prior ? " · " + s.prior + " historical successes excluded" : ""}</small></section>
 <section class="panel"><h3>Estimated API cost</h3><b>${usd(s.estimatedUsd)}</b>${s.calls ? `<svg class="segments" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" fill="var(--line)"/><rect width="${(100 * s.priced) / s.calls}" height="6" fill="#689eff"/></svg>` : ""}<small>USD · ${s.priced} of ${s.calls} priced</small><small>${s.measured ? number(s.input + s.output) + " measured tokens" : "No token readings"}${s.assumed ? " · " + s.assumed + " estimated without full cache data" : ""}</small></section>
 <section class="panel"><h3>Reader calls · last 30 days</h3><div class="histogram">${series.map((r) => `<svg viewBox="0 0 10 54" preserveAspectRatio="none" role="img"><title>${r.day} · ${r.filing} filing · ${r.calls - r.filing} media</title><rect width="10" height="54" rx="2" fill="var(--faint)"/><rect width="10" y="${54 - (r.calls ? Math.max(2, (54 * r.calls) / peak) : 0)}" height="${r.calls ? Math.max(2, (54 * r.calls) / peak) : 0}" fill="#a58af5" rx="1"/><rect width="10" y="${54 - (r.filing ? Math.max(2, (54 * r.filing) / peak) : 0)}" height="${r.filing ? Math.max(2, (54 * r.filing) / peak) : 0}" rx="1"/></svg>`).join("")}</div><small>${volume} calls · ${activeDays} active days · Peak ${volume ? peak : 0}/day</small><small class="key">Filing <span>Media</span> · ${series[0]?.day} – ${series.at(-1)?.day}</small></section>
 </div>
 <div class="panel efficiency">
 <a href="/stats"><small>Median time</small><b>${seconds(s.medianMs)}</b><small>95th percentile · ${seconds(s.p95Ms)}</small></a>
 <a href="/stats"><small>Mean tokens / call</small><b>${measured(s.meanTokens)}</b><small>${s.measured} measured · ${s.timed} timed</small></a>
 <a href="/usage"><small>Input / output</small><b>${s.measured ? number(s.input) + " / " + number(s.output) : "—"}</b>${mix === null ? "" : `<svg class="segments" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" fill="#a58af5"/><rect width="${(100 * s.input) / tokens}" height="6" fill="#31be9f"/></svg>`}<small>${mix === null ? "No split" : mix + "% input"} · ${s.cachedInput === null || !s.measured ? "Cache unknown" : number(s.cachedInput) + " cached"}</small></a>
 <a href="/usage?metric=cost"><small>Est. cost / priced call</small><b>${cost}</b><small>${s.calls - s.priced} unpriced</small></a>
 </div><section class="panel models"><h3>Model usage</h3>${models || "<small>No reader calls recorded in this period.</small>"}</section>`;
}
function fileStatus(status: string) {
  const tone = ["Filed", "Confirmed", "Renamed", "Refiled"].includes(status)
    ? "good"
    : ["Needs review", "Unavailable"].includes(status)
      ? "action"
      : ["Queued", "Awaiting filing"].includes(status)
        ? "waiting"
        : "off";
  return `<span class="badge ${tone}">${text(status)}</span>`;
}
function editor(r: ReviewRow) {
  if (!r.ticket)
    return "<small>Editing requires the approved HTTPS dashboard and a current source.</small>";
  return `<form method="post" action="/corrections"><input type="hidden" name="ticket" value="${r.ticket}">
 ${
   r.exact
     ? `<label>Filename<input name="name" placeholder="${text(r.suggested || "Enter a module filename")}" maxlength="255"></label>
 <label>Move to<select name="folder"><option value="">Keep current folder</option>${r.homes?.map((h) => `<option value="${text(h)}">${text(h.replaceAll("/", " › "))}</option>`).join("")}</select></label>
 <label>Or create a Resources folder<input name="category" maxlength="64" placeholder="e.g. Course Administration"></label>
 <small>${r.suggested === r.title ? "Leave the name blank to keep it." : r.suggested ? "Folder only uses " + text(r.suggested) + "." : "Enter a module-prefixed filename when choosing a folder."} Keep the original extension. Unplaced files default to Resources › Unclassified.</small>`
     : /\.(png|jpe?g)$/iu.test(r.title)
       ? "<small>Guidance only. Moving or renaming an image can break course page links.</small>"
       : "<small>Send guidance for review. This source cannot be renamed directly.</small>"
 }
 <label class="wide">Filing guidance <small>${r.exact ? "Optional with exact changes. " : ""}Guidance alone goes to the filing reader. Keep personal details out.</small><textarea name="note" maxlength="600" rows="2" placeholder="File this with the lecture notes and keep the original topic.">${text(r.note ?? "")}</textarea></label>
 <div class="wide"><button>Queue for filing</button><small>Applies after verification. A new request replaces your previous instructions for this version.</small></div></form>`;
}
function reviewQueue(rows: ReviewRow[]) {
  const count = (status: string) =>
    rows.filter((r) => r.status === status).length;
  const options = (entries: (string | undefined)[]) =>
    Array.from(new Set(entries))
      .sort()
      .map((x) => (x ? `<option>${text(x)}</option>` : ""))
      .join("");
  const filters = rows.some((r) => r.ticket)
    ? `<div class="filters"><input type="search" aria-label="Find file" placeholder="Find a file, topic or folder"><select aria-label="Module"><option value="">All modules</option>${options(rows.map((r) => r.module))}</select><select aria-label="Status"><option value="">All statuses</option>${options(rows.map((r) => r.status))}</select><output>${rows.length} results</output></div><script src="/filing.js" defer></script>`
    : "";
  const line = (r: ReviewRow) => {
    const wrapper = r.context && /ultraDocumentBody/iu.test(r.title);
    const status = r.status ?? "Unavailable";
    return `<details data-title="${text(r.title)}" data-module="${text(r.module)}" data-status="${text(status)}"><summary><span class="code">${text(r.module)}</span><span><b>${text(wrapper ? (r.context ?? r.title) : r.title)}</b><small>${text(r.folder || (!wrapper && r.context) || r.reason || "Private collection")}</small></span>${fileStatus(status)}<small>${r.at ? show(r.at) : "—"}</small><span class="edit">${r.ticket ? (r.exact ? "Edit" : "Guide") : "Details"} ${icon("arrow")}</span></summary>
 <div ${r.anchor ? `id="${text(r.anchor)}"` : ""} class="details">${wrapper ? `<small>${text(r.title)}</small>` : ""}${r.reason ? `<p>${text(r.reason)}</p>` : ""}${r.evidence ? `<p>${text(r.evidence)}</p>` : ""}${r.owner ? `<p>${r.status === "Queued" ? "Queued for filing" : "Owner choice"} · ${text(r.owner)}</p>` : ""}${r.model ? `<small>${text(r.model)}</small>` : ""}${r.versions && r.versions > 1 ? `<small>Latest of ${r.versions} versions</small>` : ""}${editor(r)}</div></details>`;
  };
  const groups = Array.from(Map.groupBy(rows, (r) => r.module)).sort(
    ([a], [b]) => a.localeCompare(b),
  );
  const modules = groups
    .map(([module, items]) => {
      const recent = items.toSorted(
        (a, b) =>
          (b.at ?? "").localeCompare(a.at ?? "") ||
          a.title.localeCompare(b.title),
      );
      const priority = recent.filter((r) => r.reason || r.status === "Queued");
      const rest = recent.filter((r) => !r.reason && r.status !== "Queued");
      const ordered = [...priority, ...rest];
      const shown = ordered.slice(0, 5);
      const extra = ordered.slice(5);
      return `<details open class="file-group" id="module-${text(module)}"><summary><b>${text(module)}</b><small>${items.length} items · ${items.filter((r) => r.folder).length} placed${priority.length ? " · " + priority.length + " to follow up" : ""}</small>${icon("arrow")}</summary>
    ${shown.map(line).join("")}${extra.length ? `<details class="more-files"><summary>Show ${extra.length} more · ${text(module)} ${icon("arrow")}</summary>${extra.map(line).join("")}</details>` : ""}</details>`;
    })
    .join("");
  return `<section class="panel files"><div class="heading"><h2>Filing decisions</h2><small>${rows.length} items · ${rows.filter((r) => r.folder).length} placed · ${count("Queued")} queued · ${count("Needs review")} need review</small></div>
  ${filters}${modules || "<p>No current decisions available.</p>"}</section>`;
}
type Route =
  | "/tasks"
  | "/semesters"
  | "/modules"
  | "/assessments"
  | "/corrections"
  | "/filing"
  | "/"
  | "/schedule"
  | "/usage"
  | "/stats"
  | "/run";
function schedulePanel(d: Dashboard) {
  return `<section class="panel plan"><div class="heading"><h2>Schedule</h2><small>Singapore time</small></div>
  <div class="run headings"><span>Automation</span><span>Frequency</span><span>Next</span><span>Last run</span><span>Result</span></div>
  ${d.schedule.map((r) => `<div class="run"><div><b>${r.title}</b><small>${r.detail}</small></div><div>${r.cadence}</div><div><small class="mobile">Next</small>${!r.confirmed ? "Unverified" : r.next ? (r.approximate ? "≈ " : "") + show(r.next) : r.approximate ? "Interval" : "On change"}</div><div><small class="mobile">Last run</small>${show(r.last)}</div><div><span class="badge ${r.level}">${labels[r.state]}</span></div></div>`).join("")}
  </section>`;
}
const usd = (amount: number | null) => (amount === null ? "—" : money(amount));
const measured = (n: number | null) => (n === null ? "—" : number(n));
const seconds = (ms: number | null) =>
  ms === null ? "—" : `${(ms / 1000).toFixed(2)} s`;
function metrics(items: [string, string, string][]) {
  return `<div class="metrics">${items.map(([name, value, caption]) => `<div><small>${name}</small><b>${value}</b><small>${caption}</small></div>`).join("")}</div>`;
}
function breakdown(parts: { filing: Total; media: Total }, stats: boolean) {
  const head = stats
    ? ["Reader", "Mean time", "Mean tokens", "Failed", "Retries"]
    : ["Reader", "Calls", "Input", "Output", "Est. USD"];
  return `<div class="table"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${(
    [
      ["Filing", parts.filing],
      ["Media", parts.media],
    ] as const
  )
    .map(([name, s]) => {
      const cells = stats
        ? [
            seconds(s.meanMs),
            measured(s.meanTokens),
            s.calls > s.prior ? number(s.failures) : "—",
            s.calls > s.prior ? number(s.retries) : "—",
          ]
        : [
            number(s.calls),
            s.measured ? number(s.input) : "—",
            s.measured ? number(s.output) : "—",
            usd(s.estimatedUsd),
          ];
      return `<tr><th scope="row">${name}</th>${cells.map((cell, i) => `<td data-label="${head[i + 1]}">${cell}</td>`).join("")}</tr>`;
    })
    .join("")}</tbody></table></div>`;
}
function periods(d: Dashboard, stats: boolean) {
  const tabs = [
    ["today", "Today"],
    ["week", "Week"],
    ["month", "Month"],
    ["all", "All time"],
  ] as const;
  return `<section class="panel periods"><div class="heading"><h2>${stats ? "Reader averages" : "Token usage"}</h2><fieldset><legend class="sr">Period</legend>${tabs.map(([id, title]) => `<label><input type="radio" name="period" value="${id}" ${id === "all" ? "checked" : ""}><span>${title}</span></label>`).join("")}</fieldset></div>
  ${d.incomplete.length ? `<div class="foot"><span class="badge action">Incomplete · ${d.incomplete.join(", ")}</span></div>` : ""}
  ${tabs
    .map(([id, title]) => {
      const interval = d.periods[id],
        s = interval.total;
      const count = number(s.calls);
      const dates = interval.since
        ? `Since ${interval.since} SGT`
        : "All saved records";
      const tracked = s.calls - s.prior;
      const grid: [string, string, string][] = stats
        ? [
            ["Mean reader time", seconds(s.meanMs), `${number(s.timed)} timed`],
            [
              "Mean tokens",
              measured(s.meanTokens),
              `${number(s.measured)} measured`,
            ],
            [
              "Failed calls",
              tracked ? number(s.failures) : "—",
              `${number(tracked)} tracked`,
            ],
            [
              "Retries",
              tracked ? number(s.retries) : "—",
              `${s.unknown} unmeasured`,
            ],
          ]
        : [
            [
              "Total tokens",
              s.measured ? number(s.input + s.output) : "—",
              `${count} calls · ${s.unknown} unmeasured`,
            ],
            [
              "Input",
              s.measured ? number(s.input) : "—",
              `Cached · ${s.measured ? measured(s.cachedInput) : "—"}`,
            ],
            [
              "Output",
              s.measured ? number(s.output) : "—",
              `Reasoning · ${s.measured ? measured(s.reasoning) : "—"}`,
            ],
            [
              "Est. API · USD",
              usd(s.estimatedUsd),
              `${s.priced} of ${count} priced`,
            ],
          ];
      return `<div class="period ${id}" aria-label="${title}"><small class="foot">${dates}${s.calls ? "" : " · No usage recorded"}</small>${metrics(grid)}${breakdown(interval, stats)}
    <small class="foot">${[s.notes ? `${s.notes} note calls in Media` : "", s.prior ? `${number(s.prior)} earlier successes · Saved date` : "", !stats && s.assumed ? `${s.assumed} calls · Missing cache detail at regular input rates` : "", s.reservedTokens ? `${number(s.reservedTokens)} reserved · Excluded` : ""].filter(Boolean).join(" · ")}</small></div>`;
    })
    .join("")}</section>`;
}
function statistics(d: Dashboard, host: Resources | undefined) {
  const percent = (n: number | null) => (n === null ? "—" : `${n}%`);
  const gb = (n: number | null) =>
    n === null ? "—" : `${(n / 2 ** 30).toFixed(1)} GiB`;
  const flags = [
    ...d.routes.flatMap((r) =>
      channels.map(([key, caption]) => ({
        name: `${r.name} ${r.role} · ${caption}`,
        status: r[key],
      })),
    ),
    ...d.services,
  ].filter((v) => v.status.level === "action");
  return `<section class="panel extra"><div class="heading"><h2>Host</h2><small>On refresh · System-wide</small></div>${metrics(
    [
      ["CPU", percent(host?.cpu ?? null), "250 ms sample"],
      ["GPU", percent(host?.gpu ?? null), "Device utilization"],
      ["Memory", gb(host?.memory ?? null), `Active + wired + compressed`],
      ["Physical RAM", gb(host?.capacity ?? null), "Installed"],
    ],
  )}</section>${periods(d, true)}<section class="panel extra"><div class="heading"><h2>Current issues</h2><small>${flags.length} signals</small></div>${flags.map((s) => `<div class="issue"><b>${text(s.name)}</b>${badge(s.status)}<small>${show(s.status.observedAt)}</small><p>${text(s.status.detail)}</p></div>`).join("")}</section>`;
}

function button(ticket: string | null, label: string) {
  return `<form action="/run" method="post"><button type="submit" name="run" value="${ticket ?? ""}" ${ticket ? "" : "disabled"}>${text(label)}</button></form>`;
}
function runPanel(view: RunView | undefined) {
  if (!view?.choices.length)
    return '<section class="panel"><div class="heading"><h2>Manual runs disabled</h2></div></section>';
  const { last, hold, choices, all } = view;
  const count = choices.reduce((n, c) => n + c.roles.length, 0);
  const completed = last?.steps.filter((s) => s.ms !== undefined) ?? [];
  const total = completed.reduce((n, s) => n + (s.ms ?? 0), 0);
  const waiting = ["Empty", "Locked", "Busy", "Held", "Queued", "Running"];
  const failed = completed.filter(
    (s) => !waiting.includes(s.detail.status) && s.detail.status !== "Verified",
  ).length;
  const progress = last
    ? `<section class="panel extra"><div class="heading"><div><h2>${last.active ? "Running" : "Last run"}</h2><small>${show(last.started)} SGT · Sites ${completed.length}/${last.steps.length} · Issues ${failed}${completed.length ? ` · ${seconds(total / completed.length)} mean` : ""}</small></div></div>
 ${last.steps
   .map(({ name, role, detail, ms }) => {
     const state = detail.status;
     const level =
       state === "Verified"
         ? "good"
         : waiting.includes(state)
           ? "waiting"
           : "action";
     const counts =
       "placed" in detail && detail.locations
         ? `<p>Files +${detail.placed} · Records +${detail.recorded} · Lessons +${detail.lessons}${detail.locations.length ? ` · ${detail.locations.map(text).join(" · ")}` : ""}</p>`
         : "";
     const time =
       "elapsed" in detail
         ? `<small>Pull ${seconds(detail.elapsed.acquisition)} · Filing ${seconds(detail.elapsed.filing)} · Index ${seconds(detail.elapsed.index)}</small>`
         : "";
     return `<div class="run-row"><div><b>${text(name)} · ${text(role)}</b>${counts}${time}</div><div class="result"><span class="badge ${level}">${text(state)}</span>${ms === undefined ? "" : `<small>${seconds(ms)}</small>`}</div></div>`;
   })
   .join("")}</section>`
    : "";
  return `${progress}<section class="panel actions"><div class="heading"><div><h2>Run now</h2><small>${hold ?? `${count} sites · Choose one module or project`}</small></div></div>
 ${choices.map((c) => `<div class="run-row"><div><b>${text(c.name)}</b><small>${c.roles.map(text).join(" + ")}</small></div>${button(c.ticket, `Run ${c.name}`)}</div>`).join("")}<details><summary>All approved sites (${count})</summary><div class="run-row"><p>Pull and file every enabled module and project.</p>${button(all, "Run all")}</div></details></section>`;
}
export function page(
  d: Dashboard & { auto?: boolean },
  route: Route = "/",
  host?: Resources,
  run?: RunView,
  filters = initial,
  access?: RunView["access"],
  reviews: ReviewRow[] = [],
  gallery: Gallery = null,
  modules: Semester | null = null,
  history: Archive | null = null,
) {
  const tabs = [
    ["/", "Overview"],
    ["/tasks", "Tasks"],
    ["/modules", "Modules"],
    ["/assessments", "Assessments"],
    ["/filing", "Filing"],
    ["/semesters", "Archive"],
    ["/schedule", "Schedule"],
    ["/usage", "Usage"],
    ["/stats", "Stats"],
    ["/run", "Run now"],
  ] as const;
  const body =
    route === "/tasks"
      ? todos(d, modules, false)
      : route === "/semesters"
        ? archivePanel(history)
        : route === "/modules" || route === "/assessments"
          ? study(d, modules, reviews, route)
          : route === "/filing" || route === "/corrections"
            ? reviewQueue(reviews.filter(visible))
            : route === "/run"
              ? accessPanel(d, run) + runPanel(run)
              : route === "/schedule"
                ? schedulePanel(d)
                : route === "/usage"
                  ? usagePanel(d, filters) +
                    '<details class="panel extra"><summary>Calendar periods and all-time totals</summary>' +
                    periods(d, false) +
                    "</details>"
                  : route === "/stats"
                    ? performance(d, true) +
                      filingReport(d, reviews.filter(visible)) +
                      statistics(d, host)
                    : `${operations(d, reviews)}${alerts(d)}${study(d, modules, reviews, "/")}${overview(d, reviews, gallery)}${performance(d)}${filingReport(d, reviews.filter(visible))}${accessPanel(d, undefined, access)}<div class="layout"><div>${courses(d)}</div>${services(d)}</div>`;
  const seconds = d.auto ? cadence(route, reviews) : 0;
  const refresh = seconds
    ? `<button type="button" id="cadence" data-seconds="${seconds}" aria-pressed="false" title="Pause automatic refresh">Auto · ${seconds >= 60 ? seconds / 60 + "m" : seconds + "s"}</button><script src="/refresh.js" defer></script>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${run?.last?.active ? '<meta http-equiv="refresh" content="4">' : ""}<meta name="viewport" content="width=device-width, initial-scale=1"><title>Academic OS · ${text(d.semester)}</title><link rel="stylesheet" href="/dashboard.css"><link rel="icon" href="data:,"></head>
 <body><header><div class="wrap"><h1><span class="mark">${icon("book")}</span>Academic OS <span class="semester">${text(d.semester)}</span></h1><small>${show(d.asOf)} SGT</small>${refresh}<a href="${route === "/usage" ? usageHref(filters) : route}">${icon("refresh")}Refresh</a></div></header>
 <main class="wrap"><nav>${tabs.map(([url, title]) => `<a href="${url}"${route === url ? ' aria-current="page"' : ""}>${title}</a>`).join("")}</nav>${body}
 <footer>Academic OS + NTULearn · Singapore time</footer></main></body></html>`;
}

function study(
  d: Dashboard,
  modules: Semester | null,
  files: ReviewRow[],
  route: "/" | "/modules" | "/assessments",
) {
  if (!modules?.length)
    return (
      '<section class="panel heading"><h2>Active modules</h2><small>' +
      (modules ? "No modules configured" : "Module data unavailable") +
      "</small></section>"
    );
  const today = new Date(Date.parse(d.asOf) + 28800000)
    .toISOString()
    .slice(0, 10);
  const entries = modules.flatMap(
    (m) => m.assessments?.map((a) => ({ ...a, code: m.code })) ?? [],
  );
  const upcoming = entries
    .filter((a) => a.date && a.date >= today)
    .sort(
      (a, b) =>
        (a.date ?? "").localeCompare(b.date ?? "") ||
        a.code.localeCompare(b.code),
    );
  const dated = modules.filter((m) =>
    m.assessments?.some((a) => a.date),
  ).length;
  const missing = modules.filter((m) => !m.assessments).length;
  const coverage =
    dated +
    " / " +
    modules.length +
    " profiles with dates" +
    (missing ? " · " + missing + " unavailable" : "");
  const link = (code: string) => "/modules#study-" + encodeURIComponent(code);
  const dateRow = (a: (typeof entries)[number]) => {
    const days = a.date
      ? (Date.parse(a.date) - Date.parse(today)) / 86400000
      : null;
    const state =
      days === null
        ? "Date pending"
        : days < 0
          ? "Past"
          : days === 0
            ? "Today"
            : days === 1
              ? "Tomorrow"
              : "In " + days + " days";
    return `<a class="exam" href="${link(a.code)}"><b>${text(a.code)} · ${text(a.component)}</b><small>${a.date ?? "Undated"} · ${a.weight ?? "Weight unknown"}${a.flag === "tentative" ? " · Tentative" : a.flag === "revised" ? " · Revised" : ""}</small><span class="badge ${days === null || a.flag === "tentative" ? "waiting" : days < 0 ? "off" : days <= 7 ? "action" : "good"}">${state}</span></a>`;
  };
  const agenda = (limit: number) =>
    upcoming.slice(0, limit).map(dateRow).join("") ||
    '<div class="no-date"><span class="badge waiting">No upcoming dates recorded</span></div>';
  const count = (key: "lectures" | "tutorials" | "papers") =>
    modules.reduce((n, m) => n + (m.materials?.[key] ?? 0), 0);
  const totals = `<span>${count("lectures")} lectures</span><span>${count("tutorials")} tutorials</span><span>${count("papers")} past finals</span>${modules.some((m) => !m.materials) ? "<span>Partial</span>" : ""}`;
  if (route === "/")
    return `<div class="term academic"><section class="panel"><div class="heading"><h2>Active modules · ${modules.length}</h2><a href="/modules">Modules →</a></div><div class="shortcuts">${modules
      .slice(0, 8)
      .map(
        (m) =>
          `<a href="${link(m.code)}" title="${text(m.title ?? m.code)}">${text(m.code)}</a>`,
      )
      .join(
        "",
      )}</div><div class="counts">${totals}</div></section>${todos(d, modules, true)}<section class="panel"><div class="heading"><h2>Upcoming assessments</h2><a href="/assessments">All →</a></div>${agenda(2)}<small class="coverage">${coverage}</small></section></div>`;
  if (route === "/assessments") {
    const groups = modules
      .map((m) => {
        const list = entries.filter((a) => a.code === m.code);
        const status = !m.assessments
          ? "Unavailable"
          : !list.length
            ? "Plan pending"
            : list.some((a) => !a.date)
              ? "Dates pending"
              : "Dated";
        return `<details id="plan-${text(m.code)}"><summary><b>${text(m.code)}</b><span class="target">${text(m.title ?? "")}</span><span class="badge ${status === "Dated" ? "good" : status === "Unavailable" ? "action" : "waiting"}">${status}</span>${icon("arrow")}</summary>${list.map(dateRow).join("") || `<div class="details">${m.assessments ? "No components listed in the module profile." : "Profile unavailable."}</div>`}</details>`;
      })
      .join("");
    return `<div class="report-head"><h2>Assessments · ${text(d.semester)}</h2><small>Module profiles · ${today} SGT</small></div><div class="term"><section class="panel"><div class="heading"><h2>Upcoming · ${upcoming.length}</h2><small>Next 10</small></div>${agenda(10)}<small class="coverage">${coverage}</small></section><section class="panel"><div class="heading"><h2>Assessment plans</h2><small>Dates & weights</small></div>${groups}</section></div>`;
  }
  const peak = Math.max(
    1,
    ...modules.map((m) =>
      m.materials
        ? m.materials.lectures + m.materials.tutorials + m.materials.papers
        : 0,
    ),
  );
  const cards = modules
    .map((m) => {
      const map = m.materials;
      const work = m.work;
      const next = upcoming.find((a) => a.code === m.code);
      const recent = files
        .filter(
          (f) => f.module === m.code && f.folder && f.anchor && visible(f),
        )
        .sort(
          (a, b) =>
            (b.at ?? "").localeCompare(a.at ?? "") ||
            a.title.localeCompare(b.title),
        );
      const bars = map ? [map.lectures, map.tutorials, map.papers] : [];
      let offset = 0;
      const chart = bars
        .map((n, i) => {
          const x = offset;
          offset += n;
          return `<rect x="${x}" height="1" width="${n}" class="seg${i}"/>`;
        })
        .join("");
      const sites = d.routes.filter((r) => r.name === m.code);
      return `<section class="panel module" id="study-${text(m.code)}"><div class="heading"><h2>${text(m.code)}</h2>${recent.length ? `<a href="/filing#module-${encodeURIComponent(m.code)}">${recent.length} ${recent.length === 1 ? "file" : "files"} →</a>` : ""}</div><h3>${text(m.title ?? "Definition unavailable")}</h3>
 <svg class="segments" viewBox="0 0 ${peak} 1" preserveAspectRatio="none" aria-hidden="true">${chart}</svg>
 <div class="legend">${map ? bars.map((n, i) => `<span><i class="seg${i}"></i>${["Lectures", "Tutorials", "Past finals"][i]} <b>${n}</b></span>`).join("") : "Source map unavailable"}</div>
 ${map?.topics.length ? `<small>${map.topics.map(text).join(" · ")}</small>` : ""}
 <a class="module-line" href="/tasks#work-${encodeURIComponent(m.code)}"><span>Tasks</span><b>${work ? work.open + " open · " + work.done + " completed" : "Unavailable"}</b></a>
 ${work?.dates[0] ? `<small>Earliest planned work · ${work.dates[0]}</small>` : ""}
 <a class="module-line" href="/assessments#plan-${encodeURIComponent(m.code)}"><span>Next assessment</span><b>${next ? text(next.component) + " · " + next.date + (next.flag === "tentative" ? " · Tentative" : "") : m.assessments ? "No upcoming date" : "Unavailable"}</b></a>
 ${sites.map((site) => `<div class="module-line"><span>${text(site.role)} · Materials</span>${badge(site.material)}</div><div class="module-line"><span>Videos</span>${badge(site.videos)}</div>`).join("")}
 ${
   recent.length
     ? `<details><summary>Recent files · ${Math.min(3, recent.length)} ${icon("arrow")}</summary>${recent
         .slice(0, 3)
         .map(
           (f) =>
             `<a class="module-line" href="/filing#${text(f.anchor ?? "")}">${text(f.title)} ${fileStatus(f.status ?? "Filed")}</a>`,
         )
         .join("")}</details>`
     : ""
 }</section>`;
    })
    .join("");
  return `<div class="report-head"><h2>${text(d.semester)} · ${modules.length} modules</h2><small>Mapped materials · bars share one scale</small><a href="/assessments">Assessments →</a></div><div class="module-grid">${cards}</div>`;
}

export function cadence(route: Route, rows: ReviewRow[]) {
  if (route === "/run") return 0;
  if (route === "/filing" || route === "/corrections")
    return rows.some((r) => r.status === "Queued") ? 30 : 120;
  if (route === "/semesters") return 1800;
  if (route === "/modules" || route === "/assessments") return 600;
  if (route === "/usage" || route === "/schedule") return 300;
  if (route === "/tasks") return 120;
  return 60;
}

function todos(d: Dashboard, modules: Semester | null, compact: boolean) {
  if (!modules?.length)
    return '<section class="panel heading"><h2>Tasks</h2><small>Registers unavailable</small></section>';
  const today = new Date(Date.parse(d.asOf) + 28800000)
    .toISOString()
    .slice(0, 10);
  const groups = ["Earlier", "Today", "Next 7 days", "Later", "Unscheduled"];
  const items = modules
    .flatMap(
      (m) =>
        m.work?.items.map((t) => {
          const delta = t.day
            ? (Date.parse(t.day) - Date.parse(today)) / 86400000
            : null;
          const group =
            delta === null
              ? 4
              : delta < 0
                ? 0
                : delta === 0
                  ? 1
                  : delta <= 7
                    ? 2
                    : 3;
          return { ...t, group, code: m.code };
        }) ?? [],
    )
    .sort(
      (a, b) =>
        a.group - b.group ||
        (a.day ?? "").localeCompare(b.day ?? "") ||
        a.code.localeCompare(b.code) ||
        a.title.localeCompare(b.title),
    );
  const row = (t: (typeof items)[number]) =>
    `<a class="todo" href="/modules#study-${encodeURIComponent(t.code)}"><span class="code">${text(t.code)}</span><b>${text(t.title)}</b><span class="badge ${t.group === 0 ? "action" : t.group === 1 ? "waiting" : "off"}">${groups[t.group]}</span></a>`;
  const ready = modules.filter((m) => m.work).length;
  const completed = modules.reduce((n, m) => n + (m.work?.done ?? 0), 0);
  const synced = modules.filter((m) => m.work?.synced).length;
  const status = `${ready}/${modules.length} registers${synced < ready ? " · " + (ready - synced) + " sync unverified" : ""} · ${completed} completed${ready < modules.length ? " · Partial" : ""}`;
  const empty = items.length
    ? ""
    : `<div class="no-date"><span class="badge ${synced === modules.length ? "good" : "waiting"}">${ready === modules.length ? "No open tasks" : "No open tasks visible"}</span></div>`;
  if (compact)
    return `<section class="panel"><div class="heading"><h2>To do · ${items.length}</h2><a href="/tasks">Tasks →</a></div>${empty}${items.slice(0, 3).map(row).join("")}<small class="coverage">${status}</small></section>`;
  const sections = groups
    .map((name, i) => {
      const bucket = items.filter((t) => t.group === i);
      if (!bucket.length) return "";
      return `<section class="panel queue"><div class="heading"><h2>${name}</h2><small>${bucket.length} open</small></div>${bucket.slice(0, 6).map(row).join("")}${bucket.length > 6 ? `<details><summary>Show ${bucket.length - 6} more ${icon("arrow")}</summary>${bucket.slice(6).map(row).join("")}</details>` : ""}</section>`;
    })
    .join("");
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.parse(today) + 86400000 * i);
    return {
      label: date.toLocaleDateString("en-GB", {
        weekday: "short",
        timeZone: "UTC",
      }),
      n: items.filter((t) => t.day === date.toISOString().slice(0, 10)).length,
    };
  });
  const peak = Math.max(1, ...days.map((v) => v.n));
  return `<div class="report-head"><h2>To do · ${items.length} open</h2><small>${status}</small><a href="/semesters">Archive →</a></div>
 <div class="layout"><div>${sections || `<section class="panel queue"><div class="heading"><h2>Module tasks</h2></div>${empty}<small class="coverage">Active semester · saved task registers</small></section>`}
 <section class="panel queue"><div class="heading"><h2>Planned work</h2><small>Today + 6 days · SGT</small></div><div class="workweek">${days.map((v) => `<div><b>${v.n}</b><svg viewBox="0 0 30 60" preserveAspectRatio="none" aria-hidden="true"><rect width="30" height="60" rx="4"/><rect width="30" y="${60 - (60 * v.n) / peak}" height="${(60 * v.n) / peak}" rx="3"/></svg>${v.label}</div>`).join("")}</div></section></div>
 <section class="panel queue"><div class="heading"><h2>By module</h2><small>Last matching sync · SGT</small></div>${modules
   .map(
     (m) =>
       `<details id="work-${text(m.code)}"><summary><b>${text(m.code)}</b><span class="target">${m.work ? m.work.open + " open · " + m.work.done + " done" : "Unavailable"}<small>${m.work?.synced ? show(m.work.synced) : "Sync unverified"}</small></span>${icon("arrow")}</summary>${
         items
           .filter((t) => t.code === m.code)
           .map(row)
           .join("") ||
         `<small class="coverage">${m.work ? "No open tasks" : "Register unavailable"}</small>`
       }</details>`,
   )
   .join("")}</section></div>`;
}

function archivePanel(history: Archive | null) {
  if (!history?.length)
    return '<div class="panel heading"><h2>Archive</h2><small>Past semesters unavailable</small></div>';
  return (
    `<div class="report-head"><h2>Semester archive</h2><small>Saved module records · planned work excludes cancelled tasks</small></div>` +
    history
      .map(({ term, rows }, i) => {
        const dates = rows.flatMap((r) => r.work?.dates ?? []).sort();
        const weeks = Array.from(
          Map.groupBy(dates, (day) => monday(new Date(day))),
          ([week, days]) => ({ week, n: days.length }),
        );
        const peak = Math.max(0, ...weeks.map((w) => w.n));
        const done = rows.reduce((n, r) => n + (r.work?.done ?? 0), 0);
        const open = rows.reduce((n, r) => n + (r.work?.open ?? 0), 0);
        const cancelled = rows.reduce(
          (n, r) => n + (r.work?.cancelled ?? 0),
          0,
        );
        return `<details class="panel queue archive" ${i === 0 ? "open" : ""}><summary><h2>${text(term)}</h2><span class="target">${rows.length} modules · ${done} completed · ${open} open · ${cancelled} cancelled${rows.some((r) => !r.work || !r.materials) ? " · Partial" : ""}</span>${icon("arrow")}</summary>
 <div class="heading"><h2>Weekly workload</h2><small>${dates.length} dated tasks · ${weeks.length} active weeks · Peak ${peak}</small></div>
 <div class="workweek">${weeks.map((w) => `<div title="Week of ${w.week} · ${w.n} planned"><b>${w.n}</b><svg viewBox="0 0 20 60" preserveAspectRatio="none" aria-hidden="true"><rect width="20" height="60" rx="3"/><rect width="20" y="${60 - (60 * w.n) / peak}" height="${(60 * w.n) / peak}" rx="3"/></svg>${w.week.slice(5)}</div>`).join("")}</div>
 <div class="table-scroll"><table><thead><tr><th>Module</th><th>Completed</th><th>Open</th><th>Lectures</th><th>Tutorials</th><th>Past finals</th></tr></thead><tbody>${rows.map((r) => `<tr><th>${text(r.code)}</th><td>${r.work?.done ?? "—"}</td><td>${r.work?.open ?? "—"}</td><td>${r.materials?.lectures ?? "—"}</td><td>${r.materials?.tutorials ?? "—"}</td><td>${r.materials?.papers ?? "—"}</td></tr>`).join("")}</tbody></table></div></details>`;
      })
      .join("")
  );
}
