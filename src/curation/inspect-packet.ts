import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createMcpDispatcher } from "../operations/dispatch-mcp-message.js";
import type { OperationTool } from "../operations/types.js";
import type { Packet } from "./classify.js";

type Item = Packet["items"][number];
const items: Item[] = JSON.parse(await readFile("inspection.json", "utf8"));
const byId = new Map(items.map((item) => [item.id, item]));
function inspect(
  name: string,
  description: string,
  read: (item: Item) => unknown,
): OperationTool {
  return {
    name,
    title: name,
    description,
    fields: [
      {
        name: "id",
        description: "Exact edition id in this batch",
        required: true,
        maxLength: 64,
      },
    ],
    async call(input) {
      const item = byId.get(input.get("id") ?? "");
      if (!item)
        return { failed: true, report: "Unknown edition in this batch." };
      return { failed: false, report: read(item) };
    },
  };
}
const dispatch = createMcpDispatcher({
  serverInfo: { name: "filing", title: "Filing context", version: "1.0.0" },
  tools: [
    inspect(
      "preview_source",
      "Read a short sanitized excerpt or ZIP member listing for one edition.",
      (item) => ({ name: item.name, excerpt: item.body.slice(0, 1800) }),
    ),
    inspect(
      "compare_placements",
      "Compare nearby titles, prior editions and similar approved placements.",
      (item) => ({
        nearby: item.nearby?.slice(0, 6),
        history: item.history?.slice(-3),
        precedents: item.precedents?.slice(0, 3),
      }),
    ),
  ],
});
for await (const line of createInterface({ input: process.stdin })) {
  const response = await dispatch(JSON.parse(line));
  if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
}
