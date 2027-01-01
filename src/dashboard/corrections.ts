import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { sha256 } from "../checksum.js";
import { resolveStateRoot } from "../config/index.js";
import { readBoard, requestName, saveBoard } from "../curation/owner.js";
import { withMorningIndex } from "../routine/morning-index.js";
import { displayText } from "./activity.js";
import { roster } from "./campus.js";
import { optional } from "./observation.js";
import { authorized } from "./selection.js";
import { configuration } from "./snapshot.js";

type Ticket = {
  site: string;
  target: string;
  version: string;
  until: number;
  approval: string;
  origin: string;
};
export type ReviewRow = {
  module: string;
  title: string;
  reason: string;
  owner: string;
  ticket?: string;
};
export function corrections(path: string, now: () => Date) {
  const pages: Map<string, Ticket>[] = [];
  async function view(origin: string, edit: boolean) {
    const tickets = new Map<string, Ticket>();
    const config = await configuration(path);
    const root = await optional(() => resolveStateRoot(config));
    if (!root)
      return [
        {
          module: "Filing",
          title: "Review unavailable",
          reason: "Check the private state directory.",
          owner: "",
        },
      ] as ReviewRow[];
    const plan =
      edit && origin.startsWith("https://")
        ? await optional(() => authorized(path))
        : null;
    const rows: ReviewRow[] = [];
    for (const { target, siteId, name } of roster(config).sites) {
      if (target.startsWith("Research/")) continue;
      const data = await optional(() =>
        readBoard(join(root, "filing"), siteId, target),
      );
      if (!data) {
        rows.push({
          module: name,
          title: "Review unavailable",
          reason: "Check the saved filing review.",
          owner: "",
        });
        continue;
      }
      for (const row of data.rows) {
        const owner = row.requested
          ? (row.confirmed ? "Owner confirmed" : "Queued for filing") +
            " · " +
            row.requested
          : "";
        if (!edit && !row.issue && (!owner || row.confirmed)) continue;
        const reason = row.issue
          ? (displayText(row.issue, 300) ?? "Check the private filing report.")
          : !row.available && !row.confirmed
            ? "Waiting for verified source."
            : "";
        const entry: ReviewRow = {
          module: name,
          title: displayText(row.title, 255) ?? "Private attachment",
          reason,
          owner,
        };
        if (plan && row.available && row.editable) {
          const ticket = randomBytes(24).toString("base64url");
          tickets.set(ticket, {
            site: siteId,
            target,
            version: sha256(JSON.stringify(row)),
            until: now().getTime() + 900000,
            approval: plan.approval,
            origin,
          });
          entry.ticket = ticket;
        }
        rows.push(entry);
      }
    }
    if (tickets.size) {
      pages.push(tickets);
      if (pages.length > 4) pages.shift();
    }
    return rows.sort((a, b) => Number(!!b.reason) - Number(!!a.reason));
  }
  async function submit(origin: string, key: string, name: string) {
    const tickets = pages.find((page) => page.has(key));
    const token = tickets?.get(key);
    tickets?.delete(key);
    if (!token || token.origin !== origin || token.until < now().getTime())
      return 403;
    const plan = await authorized(path);
    if (plan.approval !== token.approval) return 409;
    return withMorningIndex(
      await resolveStateRoot(plan.config),
      now(),
      false,
      async (_, dir) => {
        const data = await readBoard(dir, token.site, token.target);
        const row = data.rows.find(
          (r) => sha256(JSON.stringify(r)) === token.version,
        );
        if (!row) return 409;
        if (!requestName(data, row, name)) return 400;
        await saveBoard(dir, data);
        return 303;
      },
      "filing",
    );
  }
  return { view, submit };
}
