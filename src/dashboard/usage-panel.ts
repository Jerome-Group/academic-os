import { hour } from "./observation.js";
import { rates } from "./pricing.js";
import type { Dashboard } from "./snapshot.js";

const options = {
  model: ["all", "gpt-6-luna", "gpt-6.2-sol", "gpt-6.3-astra", "other"],
  range: ["24h", "7d", "30d", "90d"],
  metric: ["tokens", "cost", "calls"],
  source: ["all", "filing", "recordings", "notes"],
  by: ["model", "day", "reader"],
} as const;
type Picks = { [K in keyof typeof options]: (typeof options)[K][number] };
export const initial: Picks = {
  model: "all",
  range: "30d",
  metric: "tokens",
  source: "all",
  by: "model",
};

export function usageOptions(query: string): Picks | null {
  const values = { ...initial };
  const seen = new Set<string>();
  for (const [key, value] of new URLSearchParams(query)) {
    if (!Object.hasOwn(options, key) || seen.has(key)) return null;
    const allowed: readonly string[] = options[key as keyof Picks];
    if (!allowed.includes(value)) return null;
    seen.add(key);
    Object.assign(values, { [key]: value });
  }
  return values;
}
export const usageHref = (p: Picks) =>
  `/usage?${new URLSearchParams(p).toString().replaceAll("&", "&amp;")}`;
type Row = Dashboard["activity"][number];
function total(rows: Row[]) {
  const out = {
    calls: 0,
    unknown: 0,
    priced: 0,
    assumed: 0,
    prior: 0,
    cost: 0,
    input: 0,
    output: 0,
    cached: 0,
    unsplitInput: 0,
    reasoning: 0,
    unsplitOutput: 0,
    savings: 0,
    detailed: 0,
  };
  for (const r of rows)
    for (const k of Object.keys(out) as (keyof typeof out)[]) out[k] += r[k];
  return { ...out, tokens: out.input + out.output };
}
type Sum = ReturnType<typeof total>;
function modelKey(name: string) {
  return name === "gpt-6-luna" ||
    name === "gpt-6.2-sol" ||
    name === "gpt-6.3-astra"
    ? name
    : "other";
}
function colorFor(name: string) {
  if (name === "gpt-6-luna") return "#518bdb";
  return name === "gpt-6.2-sol"
    ? "var(--sol)"
    : name === "gpt-6.3-astra"
      ? "var(--astra)"
      : "var(--other)";
}
const fmt = (n: number) => n.toLocaleString("en-US");
const short = (n: number) =>
  n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });
export const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: n !== 0 && Math.abs(n) < 0.01 ? 7 : 2,
  });
const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const measured = (s: Sum) => s.calls > s.unknown;
const share = (n: number, d: number) =>
  !d
    ? "—"
    : n > 0 && n / d < 0.001
      ? "&lt;0.1%"
      : `${((n / d) * 100).toFixed(1)}%`;
function groups(
  rows: Row[],
  key: "date" | "model" | "source",
  metric: Picks["metric"],
) {
  return Array.from(
    Map.groupBy(rows, (r) => r[key]),
    ([name, items]) => ({ name, items, sum: total(items) }),
  ).sort((a, b) =>
    key === "date"
      ? b.name.localeCompare(a.name)
      : b.sum[metric] - a.sum[metric] || a.name.localeCompare(b.name),
  );
}
const dot = (color: string) =>
  `<svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="${color}"/></svg>`;
function chart(
  series: ReturnType<typeof groups>,
  labels: string[],
  metric: Picks["metric"],
  hourly: boolean,
) {
  const data = series.map(({ items }) =>
    labels.map(
      (date, i) =>
        total(
          items.filter((r) =>
            hourly ? r.hoursAgo === 23 - i : r.date === date,
          ),
        )[metric],
    ),
  );
  const top = Math.max(...data.flat(), 0);
  if (!top)
    return `<div class="blank-chart">No ${metric === "cost" ? "priced" : metric === "tokens" ? "measured" : ""} activity in this range</div>`;
  const step = 10 ** (Math.floor(Math.log10(top)) - 1);
  const scale =
    metric === "calls" ? Math.ceil(top / 4) * 4 : Math.ceil(top / step) * step;
  const format = metric === "cost" ? money : short;
  const x = (i: number) => (i * 640) / (labels.length - 1);
  const y = (v: number) => 202 - (187 * v) / scale;
  const lines = data
    .map((values, j) => {
      const points = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
      const color = colorFor(series[j]?.name ?? "");
      return `<polygon points="0,202 ${points} 640,202" fill="${color}" fill-opacity=".08"/><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${values.map((v, i) => (v ? `<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${color}" stroke="var(--faint)" stroke-width="1.5"><title>${series[j]?.name} · ${labels[i]} · ${metric === "cost" ? money(v) : fmt(v)}</title></circle>` : "")).join("")}`;
    })
    .join("");
  return `<div class="plot"><div class="ylabels">${[1, 0.75, 0.5, 0.25, 0].map((n) => `<span>${format(scale * n)}</span>`).join("")}</div><svg role="img" aria-label="${hourly ? "Hourly" : "Daily"} ${metric} by model" viewBox="0 0 640 212" preserveAspectRatio="none">${[0, 0.25, 0.5, 0.75, 1].map((n) => `<path d="M0 ${y(n * scale)}H640" stroke="var(--line)" vector-effect="non-scaling-stroke"/>`).join("")}${lines}</svg>
 <div class="xlabels">${[0, 0.25, 0.5, 0.75, 1]
   .map((f) => {
     const date = labels[Math.round((labels.length - 1) * f)] ?? "";
     return `<span>${hourly ? date : dateLabel(date)}</span>`;
   })
   .join("")}</div></div>`;
}

export function usagePanel(d: Dashboard, p: Picks) {
  const { range, metric, source, by } = p;
  const hourly = range === "24h";
  const now = Date.parse(d.asOf);
  const days = Number.parseInt(range, 10);
  const labels = Array.from({ length: days }, (_, i) => {
    const stamp = new Date(
      now + 8 * hour - (days - 1 - i) * (hourly ? hour : 24 * hour),
    ).toISOString();
    return hourly ? stamp.slice(11, 16) : stamp.slice(0, 10);
  });
  const rows = d.activity.filter(
    (r) =>
      (p.model === "all" || p.model === modelKey(r.model)) &&
      (source === "all" || source === r.source.toLowerCase()) &&
      (hourly ? r.hoursAgo !== null : r.date >= (labels[0] ?? "")),
  );
  const all = total(rows);
  const models = groups(rows, "model", metric);
  const lines =
    by === "model"
      ? models
      : groups(rows, by === "day" ? "date" : "source", metric);
  const display = (s: Sum) =>
    metric === "calls"
      ? fmt(s.calls)
      : metric === "cost"
        ? s.priced
          ? money(s.cost)
          : "—"
        : measured(s)
          ? short(s.tokens)
          : "—";
  function tabs(key: keyof Picks, names: string[]) {
    return `<div class="switches" role="group" aria-label="${key}">${options[key].map((value, i) => `<a href="${usageHref({ ...p, [key]: value })}"${p[key] === value ? ' aria-current="true"' : ""}>${names[i]}</a>`).join("")}</div>`;
  }
  const title = {
    tokens: "Processed tokens",
    cost: "Est. API cost",
    calls: "Reader calls",
  }[metric];
  const parts: [string, number, string][] = [
    ["Uncached input", all.input - all.cached - all.unsplitInput, "#117961"],
    ["Cached input", all.cached, "#78b9a5"],
    ["Input · cache unknown", all.unsplitInput, "#448579"],
    ["Reasoning", all.reasoning, "#714bbc"],
    ["Other output", all.output - all.reasoning - all.unsplitOutput, "#b69fe8"],
    ["Output · split unknown", all.unsplitOutput, "#8464b5"],
  ];
  let cursor = 0;
  const visible = parts.filter(([, v]) => v > 0);
  const fact = (name: string, value: string, note: string) =>
    `<div><small>${name}</small><b>${value}</b><small>${note}</small></div>`;
  return `<section class="panel insights" aria-label="Reader usage">
 <div class="tools"><h2>Usage</h2>${tabs("source", ["All readers", "Filing", "Recordings", "Notes"])}${tabs("range", ["Past 24h", "7 days", "30 days", "90 days"])}${tabs("metric", ["Tokens", "Cost", "Calls"])}</div>
 ${d.incomplete.length ? `<p class="warning">Incomplete history · ${d.incomplete.join(", ")}</p>` : ""}
 <div class="hero-usage"><div>${p.model !== "all" ? `<a class="reset-model" href="${usageHref({ ...p, model: "all" })}">${p.model} × <span class="sr">Show all models</span></a>` : ""}<small>${title}</small><strong>${display(all)}</strong><p>${fmt(all.calls)} call${all.calls === 1 ? "" : "s"} · ${models.length} model${models.length === 1 ? "" : "s"}</p>
 ${models.map(({ name, sum }) => `<div class="model-line"><b>${dot(colorFor(name))}<a href="${usageHref({ ...p, model: p.model === "all" ? modelKey(name) : "all" })}" title="${p.model === "all" ? "Isolate this model" : "Show all models"}">${name}</a></b><b>${display(sum)}</b><small>${share(sum[metric], all[metric])} · ${fmt(sum.calls)} call${sum.calls === 1 ? "" : "s"} · ${sum.priced ? money(sum.cost) : "Unpriced"}</small></div>`).join("")}</div>
 <div><h3>${hourly ? "Hourly" : "Daily"} ${title.toLowerCase()} by model</h3>${chart(models, labels, metric, hourly)}</div></div>
 <div class="usage-facts">
 ${fact("Processed tokens", measured(all) ? fmt(all.tokens) : "—", `${fmt(all.calls - all.unknown)} measured calls`)}
 ${fact("Input", measured(all) ? fmt(all.input) : "—", all.unsplitInput ? "Cache split incomplete" : `${fmt(all.cached)} cached`)}
 ${fact("Output", measured(all) ? fmt(all.output) : "—", all.unsplitOutput ? "Reasoning split incomplete" : `${fmt(all.reasoning)} reasoning`)}
 ${fact("Est. API cost", all.priced ? money(all.cost) : "—", `${all.priced} of ${all.calls} priced`)}
 ${fact("Est. cache savings", all.detailed && all.detailed === all.calls - all.unknown ? money(all.savings) : "—", `${all.detailed} calls with detail`)}
 </div>
 ${
   all.tokens
     ? `<div class="composition"><h3>Tokens by type</h3><svg viewBox="0 0 1000 10" width="100%" height="10" preserveAspectRatio="none" aria-hidden="true">${visible
         .map(([, v, color]) => {
           const x = cursor;
           cursor += (1000 * v) / all.tokens;
           return `<rect x="${x}" width="${cursor - x}" height="10" fill="${color}"/>`;
         })
         .join(
           "",
         )}</svg><div>${visible.map(([name, v, color]) => `<span>${dot(color)}${name} <b>${fmt(v)}</b></span>`).join("")}</div></div>`
     : ""
 }
 <div class="tools"><h3>Breakdown</h3>${tabs("by", ["Model", "Day", "Reader"])}</div>
 <div class="usage-scroll" tabindex="0" role="region" aria-label="Usage breakdown"><table><thead><tr><th scope="col">${by === "day" ? "Date" : by === "model" ? "Model" : "Reader"}</th>${["Calls", "Input", "Output", "Est. API · USD", "Tokens", "Share"].map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead>
 <tbody>${lines.map(({ name, sum }) => `<tr><th scope="row">${by === "model" ? dot(colorFor(name)) : ""}${name}</th><td>${fmt(sum.calls)}</td><td>${measured(sum) ? fmt(sum.input) : "—"}</td><td>${measured(sum) ? fmt(sum.output) : "—"}</td><td>${sum.priced ? money(sum.cost) : "—"}</td><td>${measured(sum) ? fmt(sum.tokens) : "—"}</td><td>${share(sum[metric], all[metric])}</td></tr>`).join("") || '<tr><td colspan="7">No recorded calls</td></tr>'}</tbody></table></div>
 <details><summary>Standard API rates · USD per million tokens</summary>
 <div class="usage-scroll" role="region" tabindex="0" aria-label="Model pricing"><table><thead><tr><th>Model</th><th>Input</th><th>Cached</th><th>Cache write</th><th>Output</th></tr></thead>
 <tbody>${Object.entries(rates)
   .map(
     ([name, r]) =>
       `<tr><th scope="row">${name}</th>${[r.input, r.cached, r.write, r.output].map((n) => `<td>$${n}</td>`).join("")}</tr>`,
   )
   .join("")}</tbody></table></div>
 <small class="source-note">Above 272,000 input tokens, input and cache rates double and output costs 1.5×. Cache writes assume 30 minutes.</small></details>
 <small class="source-note">${[`Share by ${metric} · Singapore time`, all.prior ? `${all.prior} earlier recordings use the saved date` : "", all.unknown ? `${all.unknown} calls have no token measurements` : "", all.assumed ? `${all.assumed} estimates assume standard rates for missing cache detail` : "", `API equivalent at ${d.priceDate} rates, excluding subscriptions`].filter(Boolean).join(" · ")}</small></section>`;
}
