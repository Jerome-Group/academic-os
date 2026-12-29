import type { Observation, State } from "./observation.js";
import type { Dashboard } from "./snapshot.js";
import type { Usage } from "./usage.js";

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
    const key = `<span>${channel}</span> ${badge(row)} <small>Last success · ${show(row.lastSuccess)}</small><p>${text(row.detail)}</p>`;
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
function measured(row: Usage) {
  const label = `<b>${row.label}</b>`;
  if (row.status !== "observed")
    return `<div>${label}<small>${row.status === "absent" ? "No usage recorded" : "Unverified ledger"}</small></div>`;
  const s = row.summary;
  return `<details><summary>${label}<span>${s.calls} / ${row.weekCalls} calls</span>${icon("arrow")}</summary><div class="details"><p>${number(s.input + s.output)} measured · ${number(s.reservedTokens)} reserved · ${number(row.weekTokens)} weekly allowance</p><p>${number(s.input)} input · ${number(s.output)} output · ${s.unknown} unmeasured · ${s.retries} retries · ${s.failures} failures</p>${row.notes === null ? "" : `<small>Includes ${row.notes} note calls</small>`}</div></details>`;
}
export function page(d: Dashboard) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Academic OS · ${text(d.semester)}</title><link rel="stylesheet" href="/dashboard.css"><link rel="icon" href="data:,"></head>
 <body><header><div class="wrap"><h1><span class="mark">${icon("book")}</span>Academic OS <span class="semester">${text(d.semester)}</span></h1><small>${show(d.asOf)} SGT</small><a href="/">${icon("refresh")}Refresh</a></div></header>
 <main class="wrap">${alerts(d)}<div class="layout"><div>${courses(d)}<section class="panel usage" aria-labelledby="usage"><div class="heading"><h2 id="usage">Weekly usage</h2><small>Since ${d.week} SGT</small></div><div class="spend">${d.spend.map(measured).join("")}</div></section></div>${services(d)}</div>
 <footer>Academic OS + NTULearn · Read-only · Singapore time</footer></main></body></html>`;
}
