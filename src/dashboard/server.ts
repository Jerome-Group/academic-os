import { once } from "node:events";
import { createServer } from "node:http";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { resolveTailnetAddresses } from "../operations/tailnet-address.js";
import { page } from "./page.js";
import { resources } from "./resources.js";
import { configuration, snapshot } from "./snapshot.js";
import { theme } from "./theme.js";

export const dashboardPort = 4767;
export async function serve(
  path: string,
  port = dashboardPort,
  interfaces = networkInterfaces,
) {
  await configuration(path);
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
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    const reply = (code: number, mime: string, body: string) => {
      res.writeHead(code, { "Content-Type": `${mime}; charset=utf-8` });
      res.end(body);
    };
    const address = req.headers.host;
    if (
      !matches(address) ||
      (req.headers.origin && req.headers.origin !== `http://${address}`) ||
      !["none", "same-origin"].includes(req.headers["sec-fetch-site"] ?? "none")
    )
      return reply(403, "text/plain", "Local access only.");
    if (req.method !== "GET") return reply(405, "text/plain", "Read only.");
    if (req.url === "/dashboard.css") return reply(200, "text/css", theme);
    if (
      req.url !== "/" &&
      req.url !== "/status.json" &&
      req.url !== "/schedule" &&
      req.url !== "/usage" &&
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
      if (req.url === "/stats") {
        sampling ??= resources().finally(() => {
          sampling = undefined;
        });
        return reply(200, "text/html", page(current, req.url, await sampling));
      }
      reply(200, "text/html", page(current, req.url));
    } catch {
      reply(
        503,
        "text/plain",
        "Unable to read the local Academic OS configuration. Check the Mini and refresh.",
      );
    }
  });
  server.listen(port, host);
  await once(server, "listening");
  const bound = server.address();
  if (!bound || typeof bound === "string")
    throw new Error("Local dashboard unavailable.");
  boundPort = bound.port;
  return { server, url: `http://${host}:${boundPort}/` };
}
