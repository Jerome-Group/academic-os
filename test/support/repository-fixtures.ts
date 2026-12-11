import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { Agent, request, type RequestOptions, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { duplexPair } from "node:stream";
import { startOperationsServer } from "../../src/operations/serve-operations.js";

const transportMode = process.env.ACADEMIC_OS_REPOSITORY_FIXTURE_TRANSPORT;
export const repositorySandboxFixture =
  transportMode === "unix" || transportMode === "stream";

export async function startOperationsHttpFixture(
  options: Parameters<typeof startOperationsServer>[0],
  start = startOperationsServer,
) {
  if (transportMode === "stream")
    return await startStreamFixture(options, start);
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
    return await requestFixture(input, target, { socketPath });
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

async function startStreamFixture(
  options: Parameters<typeof startOperationsServer>[0],
  start: typeof startOperationsServer,
) {
  const servers = new Map<string, Server>();
  const running = await start({
    ...options,
    async listen(server, host) {
      servers.set(host, server);
      return 1;
    },
  });
  const fetchFixture: typeof fetch = async (url, options) => {
    const input = new Request(url, options);
    const target = new URL(input.url);
    const server = servers.get(target.hostname.replace(/^\[|\]$/gu, ""));
    assert.ok(server, "Expected an isolated HTTP fixture server");
    const [client, peer] = duplexPair();
    for (const stream of [client, peer]) {
      Object.assign(stream, {
        setTimeout: () => stream,
        setNoDelay: () => stream,
        setKeepAlive: () => stream,
        destroySoon: () => stream.end(),
      });
    }
    server.emit("connection", peer);
    const agent = new Agent({ keepAlive: false });
    agent.createConnection = () => client;
    try {
      return await requestFixture(input, target, { agent });
    } finally {
      agent.destroy();
      client.destroy();
      peer.destroy();
    }
  };
  return { ...running, fetch: fetchFixture };
}

async function requestFixture(
  input: Request,
  target: URL,
  transport: RequestOptions,
) {
  const body =
    input.body === null ? undefined : Buffer.from(await input.arrayBuffer());
  return await new Promise<Response>((resolve, reject) => {
    const call = request(
      {
        ...transport,
        path: target.pathname + target.search,
        method: input.method,
        headers: Object.fromEntries(input.headers),
        signal: input.signal,
      },
      (response) => {
        const chunks: Buffer[] = [];
        const headers = new Headers();
        for (const [name, value] of Object.entries(response.headers))
          for (const part of Array.isArray(value) ? value : [value])
            if (part !== undefined) headers.append(name, part);
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          resolve(
            new Response(chunks.length > 0 ? Buffer.concat(chunks) : null, {
              status: response.statusCode ?? 500,
              headers,
            }),
          );
        });
        response.on("error", reject);
      },
    );
    call.on("error", reject);
    call.end(body);
  });
}
