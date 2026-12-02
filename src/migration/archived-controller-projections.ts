import {
  firstDirectTableRows,
  sectionBody,
} from "../conformance/markdown-control-helpers.js";
import { validateCurationRegister } from "../conformance/validate-curation-register.js";
import { validateProfile } from "../conformance/validate-profile.js";
import { maximumPublicationFileBytes } from "../controls-publication/index.js";
import { encodeCanonicalJson } from "../controls/canonical-json.js";
import type {
  CurationControl,
  Evidence,
  EvidenceReferences,
  ProfileControl,
  TextClaim,
} from "../controls/generated/module-data-1.js";
import type { ModuleIdentity } from "../controls/generated/module-identity-1.js";
import { moduleDataSchemaId } from "../controls/schema-registry.js";
import { readStrictJson } from "../controls/strict-json.js";

const schemaVersion = 1;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function projectArchivedProfile(
  bytes: Uint8Array,
  identity: ModuleIdentity,
  original: Evidence,
) {
  const text = utf8.decode(bytes);
  if (
    text.split(/\r?\n/u, 1)[0] !==
      `# ${identity.moduleCode} — ${identity.title}` ||
    validateProfile(text, undefined, [])[0]?.status !== "pass"
  )
    return undefined;
  const evidence: EvidenceReferences = [{ kind: "evidence", id: original.id }];
  const rows = (section: string) =>
    firstDirectTableRows(sectionBody(text, section)).slice(2);
  const assessmentTable = firstDirectTableRows(
    sectionBody(text, "Assessment Structure"),
  );
  const header = assessmentTable[0] ?? [];
  const timing = header.findIndex((column) =>
    /^Timing(?:\b| and )/iu.test(column),
  );
  const coverage = header.indexOf("Coverage");
  function claim(value: string | undefined): TextClaim {
    return !value || /^(?:unknown\b|n\/?a$|tbc$|tbd$|\?$)/iu.test(value)
      ? {
          kind: "unknown",
          reason: "The archived Profile supplies no explicit value.",
          evidence,
        }
      : { kind: "known", value, evidence };
  }
  const profile: ProfileControl = {
    $schema: moduleDataSchemaId,
    schemaVersion,
    module: identity.module,
    moduleCode: identity.moduleCode,
    role: "profile",
    scope: [
      {
        id: "profile-claim:archived-scope",
        claim: sectionBody(text, "Scope").trim(),
        evidence,
      },
    ],
    teaching: [
      {
        id: "teaching-component:archived-structure",
        label: "Archived teaching structure",
        mode: "other",
        description: sectionBody(text, "Teaching Structure").trim(),
        evidence,
      },
    ],
    assessments: [],
    sourceAuthority: [],
    workspaces: [],
    gaps: [],
  };
  const oversized = { kind: "oversized" } as const;
  let remaining =
    maximumPublicationFileBytes - encodeCanonicalJson(profile).byteLength;
  if (remaining < 0) return oversized;
  function append<T>(entries: T[], entry: T) {
    remaining -= encodeCanonicalJson(entry).byteLength;
    if (entries.length > 0) remaining -= 1;
    if (remaining < 0) return false;
    entries.push(entry);
    return true;
  }
  for (const [index, row] of assessmentTable.slice(2).entries()) {
    const [label, weight] = row;
    if (
      label &&
      !append(profile.assessments, {
        id: `assessment-component:archived-${index + 1}`,
        label,
        family: "other",
        weight: claim(weight),
        timing: claim(row[timing]),
        coverage: claim(row[coverage]),
        policies: [],
        arrangements: [],
        evidence,
      })
    )
      return oversized;
  }
  for (const [index, [gap, consequence, nextEvidence]] of rows(
    "Known Gaps",
  ).entries())
    if (
      gap &&
      consequence &&
      nextEvidence &&
      !append(profile.gaps, {
        id: `profile-gap:archived-${index + 1}`,
        gap,
        consequence,
        nextEvidence,
      })
    )
      return oversized;
  return {
    kind: "projected" as const,
    profile,
    unresolved: {
      offeringRows: rows("Offering").length,
      sourceAuthorityRows: rows("Source Authority").length,
      workspaceRows: rows("Workspaces").length,
      assessmentColumns: header.filter(
        (column, i) =>
          i !== 0 &&
          i !== 1 &&
          i !== timing &&
          i !== coverage &&
          column !== "Evidence",
      ),
    },
  };
}

export function projectArchivedCuration(
  bytes: Uint8Array,
  identity: ModuleIdentity,
  original: Evidence,
) {
  const text = utf8.decode(bytes);
  const lines = text === "" ? [] : text.split(/\r?\n/u);
  if (lines.at(-1) === "") lines.pop();
  if (
    lines.some(
      (line) =>
        readStrictJson(Buffer.from(line), "archived Curation line").kind !==
        "read",
    ) ||
    validateCurationRegister(text).status !== "pass"
  )
    return undefined;
  const curation: CurationControl = {
    $schema: moduleDataSchemaId,
    schemaVersion,
    module: identity.module,
    moduleCode: identity.moduleCode,
    role: "curation",
    events: [],
    segments: [
      {
        evidence: { kind: "evidence", id: original.id },
        schema: "legacy-curation-register-jsonl",
        identityPolicy: "pending-source-and-artifact-custody",
      },
    ],
  };
  return { curation, unresolvedEvents: lines.length };
}
