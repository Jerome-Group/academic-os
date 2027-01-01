import { once } from "node:events";
import { createServer, type IncomingMessage } from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { resolveTailnetAddresses } from "../operations/tailnet-address.js";
import { recordings } from "./activity.js";
import { corrections } from "./corrections.js";
import { optional, owned } from "./observation.js";
import { page } from "./page.js";
import { resources } from "./resources.js";
import { manualRuns } from "./runs.js";
import { archive, semester } from "./semester.js";
import { configuration, snapshot } from "./snapshot.js";
import { theme } from "./theme.js";
import { usageOptions } from "./usage-panel.js";

export const dashboardPort = 4767;
const serveHost =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2}ts\.net:([1-9][0-9]{3,4})$/u;

async function requestOrigin(
  path: string,
  { headers }: IncomingMessage,
  local: (host: string) => boolean,
) {
  const host = headers.host;
  if (!host || headers["tailscale-funnel-request"] !== undefined) return null;
  const proto = headers["x-forwarded-proto"];
  const forwarded = headers["x-forwarded-host"];
  if (proto === undefined && forwarded === undefined)
    return local(host) ? `http://${host}` : null;
  const match = serveHost.exec(host);
  if (proto !== "https" || forwarded !== host || !match) return null;
  const port = Number(match[1]);
  if (port < 1024 || port > 65535) return null;
  const pin = join(dirname(path), "dashboard-https.origin");
  const origin = `https://${host}`;
  return (await optional(() => owned(pin))) === `${origin}\n` ? origin : null;
}

function sameOriginOrLink(req: IncomingMessage, origin: string) {
  const headers = req.headers;
  if (headers.origin !== undefined && headers.origin !== origin) return false;
  if (["none", "same-origin"].includes(headers["sec-fetch-site"] ?? "none"))
    return true;
  return (
    origin.startsWith("https://") &&
    req.method === "GET" &&
    req.url === "/" &&
    headers.origin === undefined &&
    headers["sec-fetch-mode"] === "navigate" &&
    headers["sec-fetch-dest"] === "document" &&
    headers["sec-fetch-user"] === "?1"
  );
}

export async function serve(
  path: string,
  port = dashboardPort,
  interfaces = networkInterfaces,
  now = () => new Date(),
  launchLogin?: () => Promise<void>,
) {
  await configuration(path);
  const reviews = corrections(path, now);
  const runs = manualRuns(path, now, launchLogin);
  const host = "127.0.0.1";
  let boundPort: number | undefined;
  function matches(authority: string) {
    if (!boundPort) return false;
    if (authority === `${host}:${boundPort}`) return true;
    try {
      return resolveTailnetAddresses(interfaces()).some(
        (ip) => isIPv4(ip) && authority === `${ip}:${boundPort}`,
      );
    } catch {
      return false;
    }
  }
  let reading: ReturnType<typeof snapshot> | undefined;
  let sampling: ReturnType<typeof resources> | undefined;
  const server = createServer(
    { requestTimeout: 10000, headersTimeout: 10000 },
    async (req, res) => {
      const editing = req.url === "/corrections" || req.url === "/filing";
      const runPage = req.url === "/run";
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'none'; ${editing || req.headers["x-forwarded-proto"] === "https" ? "script-src 'self';" : ""} style-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action '${runPage || editing ? "self" : "none"}'`,
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader(
        "Referrer-Policy",
        runPage || editing ? "same-origin" : "no-referrer",
      );
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      const reply = (code: number, mime: string, body: string) => {
        res.writeHead(code, { "Content-Type": `${mime}; charset=utf-8` });
        res.end(body);
      };
      const origin = await requestOrigin(path, req, matches);
      if (!origin || !sameOriginOrLink(req, origin))
        return reply(403, "text/plain", "Local access only.");
      if (req.url === "/corrections" && req.method === "POST") {
        if (
          !origin.startsWith("https://") ||
          req.headers.origin !== origin ||
          req.headers["content-type"] !== "application/x-www-form-urlencoded" ||
          !/^\d{1,4}$/u.test(req.headers["content-length"] ?? "") ||
          Number(req.headers["content-length"]) > 9600 ||
          req.headers["transfer-encoding"]
        )
          return reply(403, "text/plain", "Use the private HTTPS dashboard.");
        try {
          let body = "";
          for await (const part of req) body += part;
          const form = new URLSearchParams(body);
          if (
            !form.has("ticket") ||
            [...form.keys()].some(
              (k) =>
                !["ticket", "name", "category", "folder", "note"].includes(k) ||
                form.getAll(k).length !== 1,
            )
          )
            return reply(400, "text/plain", "Invalid correction.");
          const code = await reviews.submit(
            origin,
            form.get("ticket") ?? "",
            form.get("name") ?? "",
            form.get("folder") ?? "",
            form.get("category") ?? "",
            form.get("note") ?? "",
          );
          if (code !== 303)
            return reply(
              code,
              "text/plain",
              code === 400
                ? "Enter guidance or a valid change. Use a Module-prefixed filename with the original extension. Choose an existing folder or a new Resources category in Title Case. Reopen Filing to retry."
                : "Review changed or expired. Reopen Filing.",
            );
          res.writeHead(303, { Location: "/filing" });
          return res.end();
        } catch {
          return reply(
            409,
            "text/plain",
            "Filing busy or approval changed. Refresh and retry.",
          );
        }
      }
      if (runPage && req.method === "POST") {
        if (
          req.headers.origin !== origin ||
          req.headers["content-type"] !== "application/x-www-form-urlencoded" ||
          req.headers["content-length"] !== "36" ||
          req.headers["transfer-encoding"] !== undefined
        )
          return reply(403, "text/plain", "Open Run now and retry.");
        try {
          let body = "";
          for await (const part of req) body += part;
          if (!/^run=[A-Za-z0-9_-]{32}$/u.test(body))
            return reply(400, "text/plain", "Invalid choice.");
          const code = await runs.start(origin, body.slice(4));
          if (code !== 303)
            return reply(
              code,
              "text/plain",
              code === 403
                ? "Expired selection. Refresh Run now."
                : "Busy or configuration changed. Refresh Run now.",
            );
          res.writeHead(303, { Location: "/run" });
          return res.end();
        } catch {
          return reply(503, "text/plain", "Check run status.");
        }
      }
      if (req.method !== "GET") return reply(405, "text/plain", "Read only.");
      if (req.url === "/refresh.js")
        return reply(200, "text/javascript", refreshScript);
      if (req.url === "/filing.js")
        return reply(
          200,
          "text/javascript",
          `
        const [search,moduleFilter,statusFilter]=document.querySelectorAll(".filters input,.filters select");
        const filters=document.querySelector(".filters");
        filters.addEventListener("input",()=>{
          let count=0;
          for(const row of document.querySelectorAll(".files [data-module]")){
            row.hidden=!!((moduleFilter.value && row.dataset.module!==moduleFilter.value)||(statusFilter.value && row.dataset.status!==statusFilter.value)||!(row.dataset.title+" "+row.querySelector("summary").textContent).toLowerCase().includes(search.value.trim().toLowerCase()));
            if(!row.hidden)count++;
          }
          for(const group of document.querySelectorAll(".file-group")){
            const visible=group.querySelectorAll("[data-module]:not([hidden])").length;
            group.hidden=!visible;
            group.open=!!visible;
            const more=group.querySelector(".more-files");
            if(!more)continue;
            const n=more.querySelectorAll("[data-module]:not([hidden])").length;
            more.hidden=!n;
            more.open=!!(search.value||statusFilter.value||moduleFilter.value);
            more.querySelector("summary").firstChild.textContent=n+" more · "+group.querySelector("b").textContent+" ";
          }
          document.querySelector(".filters output").value=count+" results";
        });
        function reveal(){
          const file=document.getElementById(location.hash.slice(1))?.closest("details[data-module]");
          if(!file?.matches("details[data-module]"))return;
          for(let node=file;node;node=node.parentElement)if(node.matches("details"))node.open=true;
          file.scrollIntoView({block:"center"});
          file.querySelector("summary").focus({preventScroll:true});
        }
        reveal();
        addEventListener("hashchange",reveal);
        if(location.hash.startsWith("#module-")){
          moduleFilter.value=decodeURIComponent(location.hash.slice(8));
          filters.dispatchEvent(new Event("input"));
        }
      `,
        );
      if (req.url === "/dashboard.css") return reply(200, "text/css", theme);
      const filters = req.url?.startsWith("/usage?")
        ? usageOptions(req.url.slice(7))
        : null;
      if (
        !filters &&
        req.url !== "/" &&
        req.url !== "/status.json" &&
        req.url !== "/filing" &&
        req.url !== "/corrections" &&
        req.url !== "/tasks" &&
        req.url !== "/semesters" &&
        req.url !== "/modules" &&
        req.url !== "/assessments" &&
        req.url !== "/schedule" &&
        req.url !== "/usage" &&
        req.url !== "/run" &&
        req.url !== "/stats"
      )
        return reply(404, "text/plain", "Not found.");
      try {
        reading ??= snapshot(path, now()).finally(() => {
          reading = undefined;
        });
        const snapshotData = await reading;
        const current = {
          ...snapshotData,
          auto: origin.startsWith("https://"),
        };
        if (filters)
          return reply(
            200,
            "text/html",
            page(current, "/usage", undefined, undefined, filters),
          );
        if (req.url === "/status.json")
          return reply(200, "application/json", JSON.stringify(snapshotData));
        if (req.url === "/run")
          return reply(
            200,
            "text/html",
            page(current, req.url, undefined, await runs.view(origin)),
          );
        if (req.url === "/stats") {
          sampling ??= resources().finally(() => {
            sampling = undefined;
          });
          return reply(
            200,
            "text/html",
            page(
              current,
              req.url,
              await sampling,
              undefined,
              undefined,
              undefined,
              await reviews.view(origin, false, true),
            ),
          );
        }
        reply(
          200,
          "text/html",
          page(
            current,
            req.url === "/tasks" ||
              req.url === "/semesters" ||
              req.url === "/modules" ||
              req.url === "/assessments" ||
              req.url === "/schedule" ||
              req.url === "/filing" ||
              req.url === "/corrections"
              ? req.url
              : req.url === "/usage"
                ? "/usage"
                : "/",
            undefined,
            undefined,
            undefined,
            runs.access(),
            req.url === "/filing" ||
              editing ||
              req.url === "/modules" ||
              req.url === "/"
              ? await reviews.view(origin, editing, true)
              : [],
            req.url === "/"
              ? await optional(async () =>
                  recordings(await configuration(path)),
                )
              : null,
            ["/", "/modules", "/assessments", "/tasks"].includes(req.url ?? "")
              ? await optional(async () => semester(await configuration(path)))
              : null,
            req.url === "/semesters"
              ? await optional(async () => archive(await configuration(path)))
              : null,
          ),
        );
      } catch {
        reply(
          503,
          "text/plain",
          "Unable to read the local Academic OS configuration. Check the Mini and refresh.",
        );
      }
    },
  );
  server.listen(port, host);
  await once(server, "listening");
  const bound = server.address();
  if (!bound || typeof bound === "string")
    throw new Error("Local dashboard unavailable.");
  boundPort = bound.port;
  return { server, url: `http://${host}:${boundPort}/` };
}

const refreshScript = `
const control=document.getElementById("cadence");
const interval=Number(control.dataset.seconds)*1000;
const label=control.textContent;
let paused=false;
let touched=Date.now();
const activity=()=>{ touched=Date.now(); };
for(const event of ["pointerdown","keydown","scroll","input"])addEventListener(event,activity,{passive:true});
control.onclick=()=>{
 paused=!paused;
 control.setAttribute("aria-pressed",String(paused));
 control.textContent=paused?"Paused":label;
 control.title=paused?"Resume automatic refresh":"Pause automatic refresh";
};
const started=Date.now();
const initial=new Map(Array.from(document.querySelectorAll("details"),node=>[node,node.open]));
const linked=document.getElementById(location.hash.slice(1));
if(linked?.matches("details[id^=work-],details[id^=plan-]"))linked.open=true;
function check(){
 if(paused||document.hidden||Date.now()-started<interval||Date.now()-touched<15000)return;
 if(document.querySelector(".files details[data-module][open],.files textarea:focus,input:focus,select:focus,textarea:focus,input[type=radio]:checked:not([checked])"))return;
 if(Array.from(document.querySelectorAll(".files input:not([type=hidden]),.files textarea,.files select")).some(el=>el.value!==(el.defaultValue??"")))return;
 if(Array.from(initial).some(([node,open])=>node.open!==open))return;
 if(document.getSelection()?.toString())return;
 location.reload();
}
setInterval(check,5000);
document.addEventListener("visibilitychange",check);
`;
