import { lstatSync } from "node:fs";
import { isAbsolute, join, normalize, relative } from "node:path";
import {
  projectionPage,
  projectionStatuses,
  withCheckpointedHistoryIndex,
  withProjection,
} from "./history-projection.mjs";
import {
  codexHome,
  resolveRollout,
  uuid,
  withRolloutIndex,
} from "./local-effort.mjs";

const rootThread = `(agent_path IS NULL OR agent_path = '/root')
  AND CASE WHEN json_valid(source) THEN json_type(source, '$.subagent') IS NULL
           ELSE source <> 'subagent' END`;

function validScope(scope) {
  return (
    /^Modules\/(?:Y\d+S\d+|Research)\/[^/\p{C}]+$/u.test(scope) &&
    normalize(scope) === scope
  );
}

function validPath(path) {
  return (
    typeof path === "string" &&
    isAbsolute(path) &&
    normalize(path) === path &&
    !path.endsWith("/") &&
    !/\p{C}/u.test(path)
  );
}

function missingRollout(home, row) {
  try {
    const { path } = resolveRollout(home, row.rollout_path, row.id);
    return {
      location: {
        folder: relative(home, path).split("/")[0],
        compressed: path.endsWith(".zst"),
      },
      missing: false,
    };
  } catch (error) {
    return {
      location: { folder: "unavailable", projection: "unavailable" },
      missing: error.code === "ENOENT",
    };
  }
}

function validRow(row) {
  return (
    validPath(row.cwd) &&
    [0, 1].includes(row.archived) &&
    typeof row.id === "string" &&
    uuid.test(row.id)
  );
}

async function inventory(home, scopes) {
  const missing = new Set();
  const report = await withRolloutIndex(home, (db) => {
    const threads = db.prepare(
      `SELECT id, cwd, source, archived, rollout_path FROM threads
       WHERE instr(cwd || '/', ?) > 0 AND ${rootThread} ORDER BY id`,
    );
    return scopes.map((scope) => {
      const matches = [];
      for (const row of threads.iterate(`/${scope}/`)) {
        if (!validRow(row)) throw new Error();
        const rollout = missingRollout(home, row);
        if (rollout.missing) missing.add(row.id);
        matches.push({
          id: row.id,
          source: ["vscode", "cli", "exec"].includes(row.source)
            ? row.source
            : "other",
          archived: row.archived === 1,
          rollout,
        });
      }
      return { scope, matches };
    });
  });
  let statuses;
  if (missing.size) {
    try {
      statuses = await withProjection(home, (db) =>
        projectionStatuses(db, [...missing]),
      );
    } catch {
      // The initialized gap survives an unreadable, busy or unfamiliar projection.
    }
  }
  return report.map(({ scope, matches }) => ({
    scope,
    matches: matches.map(({ rollout, ...match }) => ({
      ...match,
      ...rollout.location,
      ...(rollout.missing &&
        statuses && { projection: statuses.get(match.id) }),
    })),
  }));
}

function unlinkedWorkspace(path) {
  // Historical mounts can be missing. Existing workspace components must be directories.
  let directory = "/";
  for (const component of path.slice(1).split("/")) {
    directory = join(directory, component);
    const entry = lstatSync(directory, { throwIfNoEntry: false });
    if (!entry) return true;
    if (!entry.isDirectory()) return false;
  }
  return true;
}

function recoveryTarget(home, root, id) {
  return withCheckpointedHistoryIndex(home, (db) => {
    const rows = db
      .prepare(
        `SELECT id, cwd, source, archived, rollout_path,
         (${rootThread} AND source IN ('vscode', 'cli')
          AND thread_source = 'user' AND attached_thread_parent_id IS NULL) AS eligible
       FROM threads WHERE id = ? LIMIT 2`,
      )
      .all(id);
    const row = rows[0];
    if (
      rows.length !== 1 ||
      !validRow(row) ||
      row.eligible !== 1 ||
      (row.cwd !== root && !row.cwd.startsWith(`${root}/`)) ||
      !unlinkedWorkspace(row.cwd) ||
      !missingRollout(home, row).missing
    ) {
      throw new Error();
    }
    return row;
  });
}

async function recover(home, scope, root, id, after) {
  const target = await recoveryTarget(home, root, id);
  const result = await withProjection(home, (db) => ({
    projection: projectionStatuses(db, [id]).get(id),
    ...projectionPage(db, id, after),
  }));
  const current = await recoveryTarget(home, root, id);
  if (JSON.stringify(target) !== JSON.stringify(current)) throw new Error();
  return {
    scope,
    id,
    archived: target.archived === 1,
    ...result,
  };
}

const args = process.argv.slice(2);
const recovery = args[0] === "--recover";
const [, scope, root, id, cursor] = args;
const after = cursor === undefined ? -1 : Number(cursor);
const scopes = [...new Set(args)];
const valid = recovery
  ? (args.length === 4 || args.length === 5) &&
    validScope(scope) &&
    validPath(root) &&
    root.endsWith(`/${scope}`) &&
    uuid.test(id) &&
    (cursor === undefined ||
      (/^(0|[1-9]\d*)$/u.test(cursor) && Number.isSafeInteger(after)))
  : scopes.length > 0 && scopes.every(validScope);
if (!valid) {
  console.error(
    "Supply Modules/<semester>/<module> or Modules/Research/<project>. " +
      "For authorized projection recovery use --recover <scope> <absolute-project-root> <thread-id> [nextAfter].",
  );
  process.exitCode = 1;
} else {
  try {
    const home = codexHome();
    const report = recovery
      ? await recover(home, scope, root, id, after)
      : await inventory(home, scopes);
    console.log(JSON.stringify(report));
  } catch {
    console.error(
      recovery
        ? "History projection unavailable for this exact target. Check authorized workspace and thread metadata, then report remaining coverage gaps."
        : "History index unavailable. Use Codex active and archived history for this host and report the coverage gap.",
    );
    process.exitCode = 1;
  }
}
