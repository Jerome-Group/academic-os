import type { Observation, State } from "./observation.js";
import type { Resources } from "./resources.js";
import type { RunView } from "./runs.js";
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
function measuredWeek(row: Usage) {
  const label = `<b>${row.label}</b>`;
  if (row.status !== "observed")
    return `<div>${label}<small>${row.status === "absent" ? "No usage recorded" : "Unverified ledger"}</small></div>`;
  const s = row.summary;
  return `<details><summary>${label}<span>${s.calls} / ${row.weekCalls} calls</span>${icon("arrow")}</summary><div class="details"><p>${number(s.input + s.output)} measured · ${number(s.reservedTokens)} reserved · ${number(row.weekTokens)} weekly allowance</p><p>${number(s.input)} input · ${number(s.output)} output · ${s.unknown} unmeasured · ${s.retries} retries · ${s.failures} failures</p>${row.notes === null ? "" : `<small>Includes ${row.notes} note calls</small>`}</div></details>`;
}
type Total = Dashboard["periods"]["all"]["total"];
type Route = "/" | "/schedule" | "/usage" | "/stats" | "/run";
function schedulePanel(d: Dashboard) {
  return `<section class="panel plan"><div class="heading"><h2>Schedule</h2><small>Singapore time</small></div>
  <div class="run headings"><span>Automation</span><span>Frequency</span><span>Next</span><span>Last run</span><span>Result</span></div>
  ${d.schedule.map((r) => `<div class="run"><div><b>${r.title}</b><small>${r.detail}</small></div><div>${r.cadence}</div><div><small class="mobile">Next</small>${!r.confirmed ? "Unverified" : r.next ? (r.approximate ? "≈ " : "") + show(r.next) : r.approximate ? "Interval" : "On change"}</div><div><small class="mobile">Last run</small>${show(r.last)}</div><div><span class="badge ${r.level}">${labels[r.state]}</span></div></div>`).join("")}
  </section>`;
}
const usd = (amount: number | null) =>
  amount === null
    ? "—"
    : amount > 0 && amount < 0.01
      ? "&lt;$0.01"
      : amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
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
function costs(d: Dashboard) {
  return `${periods(d, false)}<section class="panel extra"><div class="heading"><h2>Weekly allowance</h2><small>Monday · 00:00 SGT</small></div><div class="spend">${d.spend.map(measuredWeek).join("")}</div></section>
  <small class="rate">Standard API equivalent · USD · ${d.priceDate} · 30 min cache writes · Excludes subscription charges</small>`;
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
  return `${progress}<section class="panel actions"><div class="heading"><div><h2>Run now</h2><small>${hold ?? `${count} sites · Materials, recordings, filing`}</small></div>${button(all, "Run all")}</div>
 ${choices.map((c) => `<div class="run-row"><div><b>${text(c.name)}</b><small>${c.roles.map(text).join(" + ")}</small></div>${button(c.ticket, `Run ${c.name}`)}</div>`).join("")}</section>`;
}
export function page(
  d: Dashboard,
  route: Route = "/",
  host?: Resources,
  run?: RunView,
) {
  const tabs = [
    ["/", "Overview"],
    ["/schedule", "Schedule"],
    ["/usage", "Usage"],
    ["/stats", "Stats"],
    ["/run", "Run now"],
  ] as const;
  const body =
    route === "/run"
      ? runPanel(run)
      : route === "/schedule"
        ? schedulePanel(d)
        : route === "/usage"
          ? costs(d)
          : route === "/stats"
            ? statistics(d, host)
            : `${alerts(d)}<div class="layout"><div>${courses(d)}<a class="shortcut" href="/usage"><b>Weekly usage</b><span>${d.periods.week.total.measured ? `${number(d.periods.week.total.input + d.periods.week.total.output)} tokens` : "No usage recorded"} →</span></a></div>${services(d)}</div>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${run?.last?.active ? '<meta http-equiv="refresh" content="4">' : ""}<meta name="viewport" content="width=device-width, initial-scale=1"><title>Academic OS · ${text(d.semester)}</title><link rel="stylesheet" href="/dashboard.css"><link rel="icon" href="data:,"></head>
 <body><header><div class="wrap"><h1><span class="mark">${icon("book")}</span>Academic OS <span class="semester">${text(d.semester)}</span></h1><small>${show(d.asOf)} SGT</small><a href="${route}">${icon("refresh")}Refresh</a></div></header>
 <main class="wrap"><nav>${tabs.map(([url, title]) => `<a href="${url}"${route === url ? ' aria-current="page"' : ""}>${title}</a>`).join("")}</nav>${body}
 <footer>Academic OS + NTULearn · Singapore time</footer></main></body></html>`;
}
