import { randomBytes } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { sha256 } from "../checksum.js";
import { resolveConfiguredAuditTarget } from "../cohort/plan-cohort-audit.js";
import type { AcademicConfig } from "../config/index.js";
import { resolveStateRoot } from "../config/index.js";
import { writtenControlPaths } from "../conformance/control-paths.js";
import { moduleDecisions } from "../conformance/validate-curation-register.js";
import {
  defaultName,
  readBoard,
  requestChange,
  saveBoard,
} from "../curation/owner.js";
import { allowedHomes, curationEvent } from "../curation/records.js";
import { resolveTarget } from "../mounted/resolve-target.js";
import { withMorningIndex } from "../routine/morning-index.js";
import { displayText, modelEvidence } from "./activity.js";
import { roster } from "./campus.js";
import { optional, readLocal } from "./observation.js";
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
  anchor?: string;
  ticket?: string;
  exact?: boolean;
  suggested?: string;
  status?: string;
  folder?: string;
  context?: string;
  at?: string;
  note?: string;
  homes?: string[];
  versions?: number;
  evidence?: string;
  model?: string;
};
async function load(
  config: AcademicConfig,
  dir: string,
  site: string,
  target: string,
) {
  const data = await readBoard(dir, site, target);
  const { moduleRoot } = await resolveTarget(
    resolveConfiguredAuditTarget(
      config,
      config.activeSemester,
      basename(target),
    ),
  );
  const definition = await readLocal(
    join(moduleRoot, writtenControlPaths.definition),
    4 * 1024 * 1024,
  );
  const homes = allowedHomes(definition).filter((h) =>
    h.split("/").every((part) => displayText(part, 255) === part),
  );
  const register = await optional(() =>
    readLocal(
      join(moduleRoot, writtenControlPaths.curationRegister),
      4 * 1024 * 1024,
    ),
  );
  const records = moduleDecisions(register ?? "");
  const changed = new Map<string, string>();
  for (const line of register?.trimEnd().split(/\r?\n/u) ?? []) {
    if (!line) continue;
    const raw = JSON.parse(line);
    if (raw.rename || raw.refile) {
      const event = curationEvent.parse(raw);
      changed.set(event.edition, event.timestamp);
    }
  }
  const baseline = await optional(() =>
    readLocal(join(dir, "material-baseline.json"), 4 * 1024 * 1024),
  );
  const listed = new Set<string>(
    baseline ? JSON.parse(baseline).sites[site] : [],
  );
  const known = new Map(data.rows.map((r) => [r.edition, r]));
  for (const [edition, r] of records) {
    if (r.siteId !== site || r.local) continue;
    const row = known.get(edition);
    if (!row && !listed.has(edition)) continue;
    const placed = r.placement?.destination;
    const value = row ?? {
      edition,
      title: basename(placed ?? r.relativePath),
      issue: "",
      confirmed: false,
      available: true,
      editable:
        !!placed &&
        r.kind === "attachment" &&
        !/\.(?:png|jpe?g|mp4|mov|m4v|webm)$/iu.test(placed),
    };
    Object.assign(value, {
      source: r.sourceIdentity,
      context: basename(dirname(r.relativePath)),
      decision: r.decision,
      evidence: r.evidence,
      at: changed.get(edition) ?? r.timestamp,
      title: basename(placed ?? r.relativePath),
      currentFolder: placed ? dirname(placed) : undefined,
    });
    if (!row) data.rows.push(value);
  }
  return { data, definition, homes };
}
const version = (row: unknown, definition: string) =>
  sha256(JSON.stringify([row, sha256(definition)]));
export function corrections(path: string, now: () => Date) {
  const pages: Map<string, Ticket>[] = [];
  async function view(origin: string, edit: boolean, all = false) {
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
    const modelFor = all
      ? await optional(() => modelEvidence(config, now().toISOString()))
      : null;
    for (const { target, siteId, name } of roster(config).sites) {
      if (target.startsWith("Research/")) continue;
      const loaded = await optional(() =>
        load(config, join(root, "filing"), siteId, target),
      );
      if (!loaded) {
        rows.push({
          module: name,
          title: "Review unavailable",
          reason: "Check the saved filing review.",
          owner: "",
        });
        continue;
      }
      const { data, homes, definition } = loaded;
      const groups = Map.groupBy(data.rows, (r) => r.source ?? r.edition);
      for (const group of groups.values()) {
        const row = group.toSorted(
          (a, b) =>
            Number(b.available) - Number(a.available) ||
            (b.at ?? "").localeCompare(a.at ?? ""),
        )[0];
        if (!row || (!all && !row.issue && !row.pending)) continue;
        const owner = [row.category, row.folder, row.requested]
          .filter(Boolean)
          .join(" › ");
        const reason = row.issue
          ? (displayText(row.issue, 300) ?? "Check the private filing report.")
          : !row.available
            ? "Waiting for verified source."
            : "";
        const entry: ReviewRow = {
          anchor:
            "file-" +
            sha256(JSON.stringify([siteId, row.edition])).slice(0, 20),
          module: name,
          title: displayText(row.title, 255) ?? "Private attachment",
          reason,
          owner,
          versions: group.length,
          status: !row.available
            ? "Unavailable"
            : row.issue
              ? "Needs review"
              : row.pending
                ? "Queued"
                : row.confirmed
                  ? "Confirmed"
                  : row.decision === "source-only"
                    ? "Source only"
                    : row.decision === "notice"
                      ? "Notice"
                      : row.currentFolder
                        ? "Filed"
                        : "Awaiting filing",
          ...(row.at ? { at: row.at } : {}),
          ...(row.evidence
            ? { evidence: displayText(row.evidence, 320) ?? "" }
            : {}),
          ...(row.context && row.context !== "."
            ? { context: displayText(row.context, 120) ?? "" }
            : {}),
          ...(row.currentFolder
            ? {
                folder: row.currentFolder
                  .split("/")
                  .map((x) => displayText(x, 255) ?? "Private")
                  .join(" › "),
              }
            : {}),
        };
        const model = modelFor?.(row.edition, row.evidence ?? "");
        if (model) entry.model = model;
        if (plan && row.available) {
          entry.exact = row.editable;
          if (row.editable && entry.title === row.title)
            entry.suggested = defaultName(row.title, name);
          entry.homes = homes;
          entry.note = row.note ?? "";
          const ticket = randomBytes(24).toString("base64url");
          tickets.set(ticket, {
            site: siteId,
            target,
            version: version(row, definition),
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
    return rows.sort(
      (a, b) =>
        Number(!!b.reason) - Number(!!a.reason) ||
        Number(b.status === "Queued") - Number(a.status === "Queued") ||
        Number(a.status === "Source only") -
          Number(b.status === "Source only") ||
        (b.at ?? "").localeCompare(a.at ?? "") ||
        a.title.localeCompare(b.title),
    );
  }
  async function submit(
    origin: string,
    key: string,
    name: string,
    folder = "",
    category = "",
    note = "",
  ) {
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
        const { data, definition } = await load(
          plan.config,
          dir,
          token.site,
          token.target,
        );
        const row = data.rows.find(
          (r) => version(r, definition) === token.version,
        );
        if (!row) return 409;
        if (
          !requestChange(
            data,
            row,
            name.trim(),
            folder,
            category.trim(),
            note.trim().replace(/\s+/gu, " "),
            definition,
          )
        )
          return 400;
        await saveBoard(dir, data);
        return 303;
      },
      "filing",
    );
  }
  return { view, submit };
}
