import { once } from "node:events";
import { createServer } from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { resolveTailnetAddresses } from "../operations/tailnet-address.js";
import { page } from "./page.js";
import { resources } from "./resources.js";
import { manualRuns } from "./runs.js";
import { configuration, snapshot } from "./snapshot.js";
import { theme } from "./theme.js";

export const dashboardPort = 4767;
export async function serve(
  path: string,
  port = dashboardPort,
  interfaces = networkInterfaces,
  now = () => new Date(),
) {
  await configuration(path);
  const runs = manualRuns(path, now);
  const host = "127.0.0.1";
  let boundPort: number | undefined;
  function matches(authority: string | undefined) {
    if (!boundPort || !authority) return false;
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
      const runPage = req.url === "/run";
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'none'; style-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action '${runPage ? "self" : "none"}'`,
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", runPage ? "same-origin" : "no-referrer");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      const reply = (code: number, mime: string, body: string) => {
        res.writeHead(code, { "Content-Type": `${mime}; charset=utf-8` });
        res.end(body);
      };
      const address = req.headers.host;
      if (
        !address ||
        !matches(address) ||
        (req.headers.origin && req.headers.origin !== `http://${address}`) ||
        !["none", "same-origin"].includes(
          req.headers["sec-fetch-site"] ?? "none",
        )
      )
        return reply(403, "text/plain", "Local access only.");
      if (runPage && req.method === "POST") {
        if (
          req.headers.origin !== `http://${address}` ||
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
          const code = await runs.start(address, body.slice(4));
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
      if (
        req.url !== "/" &&
        req.url !== "/status.json" &&
        req.url !== "/schedule" &&
        req.url !== "/usage" &&
        req.url !== "/run" &&
        req.url !== "/stats"
      )
        return reply(404, "text/plain", "Not found.");
      try {
        reading ??= snapshot(path).finally(() => {
          reading = undefined;
        });
        const current = await reading;
        if (req.url === "/status.json")
          return reply(200, "application/json", JSON.stringify(current));
        if (req.url === "/run")
          return reply(
            200,
            "text/html",
            page(current, req.url, undefined, await runs.view(address)),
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
        reply(200, "text/html", page(current, req.url));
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
