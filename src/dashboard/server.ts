import { once } from "node:events";
import { createServer, type IncomingMessage } from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { resolveTailnetAddresses } from "../operations/tailnet-address.js";
import { corrections } from "./corrections.js";
import { optional, owned } from "./observation.js";
import { page } from "./page.js";
import { resources } from "./resources.js";
import { manualRuns } from "./runs.js";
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
      const editing = req.url === "/corrections";
      const runPage = req.url === "/run";
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'none'; style-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action '${runPage || editing ? "self" : "none"}'`,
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
      if (editing && req.method === "POST") {
        if (
          !origin.startsWith("https://") ||
          req.headers.origin !== origin ||
          req.headers["content-type"] !== "application/x-www-form-urlencoded" ||
          !/^\d{1,4}$/u.test(req.headers["content-length"] ?? "") ||
          Number(req.headers["content-length"]) > 1500 ||
          req.headers["transfer-encoding"]
        )
          return reply(403, "text/plain", "Use the private HTTPS dashboard.");
        try {
          let body = "";
          for await (const part of req) body += part;
          const form = new URLSearchParams(body);
          if (form.size !== 2)
            return reply(400, "text/plain", "Invalid correction.");
          const code = await reviews.submit(
            origin,
            form.get("ticket") ?? "",
            form.get("name") ?? "",
          );
          if (code !== 303)
            return reply(
              code,
              "text/plain",
              code === 400
                ? "Use the Module code, capitalized words separated by underscores and the original extension. Go back and retry."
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
        const current = await reading;
        if (filters)
          return reply(
            200,
            "text/html",
            page(current, "/usage", undefined, undefined, filters),
          );
        if (req.url === "/status.json")
          return reply(200, "application/json", JSON.stringify(current));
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
            page(current, req.url, await sampling),
          );
        }
        reply(
          200,
          "text/html",
          page(
            current,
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
            req.url === "/filing" || editing || req.url === "/"
              ? await reviews.view(origin, editing)
              : [],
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
