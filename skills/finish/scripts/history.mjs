import { isAbsolute, normalize, relative } from "node:path";
import {
  codexHome,
  resolveRollout,
  uuid,
  withRolloutIndex,
} from "./local-effort.mjs";

function location(home, row) {
  try {
    const { path } = resolveRollout(home, row.rollout_path, row.id);
    return {
      folder: relative(home, path).split("/")[0],
      compressed: path.endsWith(".zst"),
    };
  } catch {
    return { folder: "unavailable" };
  }
}

const scopes = new Set(process.argv.slice(2));
if (
  !scopes.size ||
  [...scopes].some(
    (scope) =>
      !/^Modules\/(?:Y\d+S\d+|Research)\/[^/\p{C}]+$/u.test(scope) ||
      normalize(scope) !== scope,
  )
) {
  console.error(
    "Supply Modules/<semester>/<module> or Modules/Research/<project>.",
  );
  process.exitCode = 1;
} else {
  try {
    const home = codexHome();
    const report = await withRolloutIndex(home, (db) => {
      const threads = db.prepare(
        `SELECT id, cwd, source, archived, rollout_path FROM threads
         WHERE instr(cwd || '/', ?) > 0 AND (agent_path IS NULL OR agent_path = '/root')
           AND CASE WHEN json_valid(source) THEN json_type(source, '$.subagent') IS NULL
                    ELSE source <> 'subagent' END
         ORDER BY id`,
      );
      const projects = [];
      for (const scope of scopes) {
        const matches = [];
        for (const row of threads.iterate(`/${scope}/`)) {
          if (
            !isAbsolute(row.cwd) ||
            normalize(row.cwd) !== row.cwd ||
            ![0, 1].includes(row.archived) ||
            !uuid.test(row.id)
          )
            throw new Error();
          matches.push({
            id: row.id,
            source: ["vscode", "cli", "exec"].includes(row.source)
              ? row.source
              : "other",
            archived: row.archived === 1,
            ...location(home, row),
          });
        }
        projects.push({ scope, matches });
      }
      return projects;
    });
    console.log(JSON.stringify(report));
  } catch {
    console.error(
      "History index unavailable. Use Codex active and archived history for this host and report the coverage gap.",
    );
    process.exitCode = 1;
  }
}
