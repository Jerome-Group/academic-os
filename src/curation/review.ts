import { moduleDecisions } from "../conformance/validate-curation-register.js";
import { sha256 } from "../checksum.js";
import { moduleControlPaths as modulePaths } from "../conformance/control-paths.js";
import { researchProjectJsonControlPaths as researchPaths } from "../conformance/research-project-control-paths.js";
import { verifyBytes, type VerifiedSite } from "../imports/observe.js";
import { editionKey, type Edition } from "../imports/records.js";
import { reason, type Route } from "../imports/targets.js";
import { readSafeFile } from "../mounted/read-safe-file.js";
import { fileStamp, type MorningIndex } from "../routine/morning-index.js";
import { allowedHomes, components } from "./records.js";
import { citesEdition, researchDecisions } from "./research.js";

async function register(route: Route, index?: MorningIndex) {
  const { root, course, kind } = route;
  const research = kind === "research-project";
  const path = research
    ? researchPaths.sourceRegister
    : modulePaths.curationRegister;
  const read = async () => {
    const text = await readSafeFile(root, path.split("/"), "Source register");
    const value = research
      ? {
          type: "research" as const,
          rows: researchDecisions(text, course.courseId, route.profile),
        }
      : { type: "module" as const, rows: moduleDecisions(text) };
    return { value, digest: sha256(text) };
  };
  return index
    ? index.observe(
        `decisions/2/${root}/${research ? course.siteId + route.profile : "module"}`,
        () => fileStamp(root, path),
        read,
      )
    : { ...(await read()), changed: false };
}

async function checkCopy(
  root: string,
  path: string,
  entry: Edition,
  index?: MorningIndex,
) {
  components(path);
  const read = async () => {
    await verifyBytes(root, { ...entry, relativePath: path });
    return { digest: entry.sha256, value: null };
  };
  if (!index) await read();
  else
    await index.observe(
      `copy/1/${root}/${path}`,
      async () =>
        JSON.stringify([
          entry.sha256,
          entry.bytes,
          await fileStamp(root, path),
        ]),
      read,
    );
}

async function context({ root, kind }: Route) {
  if (kind === "research-project")
    return {
      root,
      profile: researchPaths.profile,
      procedure: researchPaths.sourcesAndProvenance,
      register: researchPaths.sourceRegister,
      map: researchPaths.researchMap,
    };
  const definition = await readSafeFile(
    root,
    modulePaths.definition.split("/"),
    "Module Definition",
  );
  return {
    root,
    profile: modulePaths.profile,
    procedure: modulePaths.curationProcedure,
    register: modulePaths.curationRegister,
    map: modulePaths.sourceMap,
    homes: allowedHomes(definition),
  };
}

async function reviewSite(
  { route, entries }: VerifiedSite,
  gaps: string[],
  index?: MorningIndex,
) {
  const { value, changed } = await register(route, index);
  const {
    target,
    destination,
    root,
    course: { siteId },
  } = route;
  const pending = [];
  let recorded = 0,
    duplicates = 0,
    mirrorOnly = 0;
  for (const entry of entries) {
    const edition = editionKey(siteId, entry);
    const source = entry.sourceIdentity;
    const prior: string[] = [];
    try {
      if (value.type === "module") {
        const row = value.rows.find((r) => r.key === edition);
        if (row) {
          if (row.destination)
            await checkCopy(root, row.destination, entry, index);
          recorded++;
          continue;
        }
        if (entry.kind === "page") {
          mirrorOnly++;
          continue;
        }
        if (entry.kind === "attachment") {
          const matches = new Set<string>();
          for (const row of value.rows) {
            if (!row.destination) continue;
            if (row.digest === entry.sha256) matches.add(row.destination);
            if (row.source === source && row.site === siteId)
              prior.push(row.destination);
          }
          if (matches.size === 1) {
            const [path] = matches;
            if (path) {
              await checkCopy(root, path, entry, index);
              duplicates++;
              continue;
            }
          }
        }
      } else {
        const references = new Set<string>();
        for (const row of value.rows) {
          if (row.source !== source) continue;
          prior.push(row.destination);
          if (
            row.digest === entry.sha256 &&
            (await citesEdition(route, entry, row.receipt, index))
          )
            references.add(row.destination);
        }
        if (references.size === 1) {
          for (const path of references)
            await checkCopy(root, path, entry, index);
          recorded++;
          continue;
        }
      }
    } catch (error) {
      gaps.push(
        `${target}/${destination} · check academic copy for ${entry.relativePath} · ${reason(error)}`,
      );
      continue;
    }
    pending.push({
      edition,
      kind: entry.kind,
      path: entry.relativePath,
      sha256: entry.sha256,
      prior: [...new Set(prior)],
    });
  }
  return {
    target,
    destination,
    siteId,
    recorded,
    duplicates,
    mirrorOnly,
    pending,
    registerChanged: changed,
    ...(!index && pending.length ? { context: await context(route) } : {}),
  };
}

export async function reviewSites(
  verified: VerifiedSite[],
  index?: MorningIndex,
) {
  const gaps: string[] = [];
  const sites = [];
  for (const site of verified) {
    try {
      sites.push(await reviewSite(site, gaps, index));
    } catch (error) {
      gaps.push(
        `${site.route.target}/${site.route.destination} · ${reason(error)}`,
      );
    }
  }
  return { sites, gaps };
}
