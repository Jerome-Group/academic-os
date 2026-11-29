import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { request, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startOperationsServer } from "../../src/operations/serve-operations.js";

export const repositorySandboxFixture =
  process.env.ACADEMIC_OS_REPOSITORY_FIXTURE_TRANSPORT === "unix";

export async function startOperationsHttpFixture(
  options: Parameters<typeof startOperationsServer>[0],
  start = startOperationsServer,
) {
  if (!repositorySandboxFixture) return { ...(await start(options)), fetch };

  const originalCwd = process.cwd();
  const root = await mkdtemp(join(tmpdir(), "academic-os-operations-http-"));
  const sockets = new Map<string, string>();
  // Relative socket names fit Darwin's limit inside the private fixture tree.
  process.chdir(root);
  async function cleanup() {
    process.chdir(originalCwd);
    await rm(root, { recursive: true, force: true });
  }
  async function listen(server: Server, host: string): Promise<number> {
    const socket = host.includes(":") ? "ipv6.sock" : "ipv4.sock";
    sockets.set(host, socket);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socket, () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    return 0;
  }
  const fetchFixture: typeof fetch = async (url, options) => {
    const input = new Request(url, options);
    const target = new URL(input.url);
    const host = target.hostname.replace(/^\[|\]$/gu, "");
    const socketPath = sockets.get(host);
    assert.ok(socketPath, "Expected a bound fixture listener");
    const body =
      input.body === null ? undefined : Buffer.from(await input.arrayBuffer());
    return await new Promise((resolve, reject) => {
      const call = request(
        {
          socketPath,
          path: target.pathname + target.search,
          method: input.method,
          headers: Object.fromEntries(input.headers),
          signal: input.signal,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () => {
            resolve(
              new Response(chunks.length > 0 ? Buffer.concat(chunks) : null, {
                status: response.statusCode ?? 500,
                headers: response.headers as Record<string, string>,
              }),
            );
          });
          response.on("error", reject);
        },
      );
      call.on("error", reject);
      call.end(body);
    });
  };
  try {
    const running = await start({ ...options, listen });
    return {
      urls: running.urls,
      fetch: fetchFixture,
      async close() {
        try {
          await running.close();
        } finally {
          await cleanup();
        }
      },
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
