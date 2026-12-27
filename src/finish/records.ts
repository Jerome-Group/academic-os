import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { join, posix } from "node:path";
import { stringify } from "yaml";
import { sha256 } from "../checksum.js";
import { researchProjectControlPaths } from "../conformance/research-project-control-paths.js";
import {
  groupNumberedRecords,
  type NumberedRecord,
  numberedRecordId,
  type PaperBinding,
  readRecordHeader,
  recordIdentity,
  recordNumberKey,
  resolveRecordReplacement,
} from "../contract/numbered-record.js";
import {
  moduleTaskProvenanceKeys,
  researchTaskProvenanceKeys,
  taskRegisterPath,
} from "../contract/task-register.js";
import {
  replaceText,
  requireNoPendingExchange,
  stageExclusive,
  withPublisher,
} from "../curation/publication.js";
import {
  acceptsFinalAttemptTask,
  acceptsFinalReviewTask,
  classifyFinalTask,
} from "../learning-materials/final-papers.js";
import {
  locatedRecord,
  readRecordRenames,
  type RecordRenames,
} from "../learning-materials/record-renames.js";
import { optionalLstat } from "../mounted/seed-file.js";
import { createJsonTaskRegisterStore } from "../tasks/json-task-register-store.js";
import { createModuleTaskRegisterStore } from "../tasks/module-task-register-store.js";
import { FinishProblem } from "./finish-problem.js";
import {
  recordDirectory,
  recordText,
  requireModuleRecordScope,
  requireRecordAuthority,
  verifyRecordEvidence,
} from "./record-evidence.js";
import {
  projectRecordLink,
  researchMapPath,
  researchRecordSources,
} from "./record-research.js";
import { openRecordState, type RecordAllocation } from "./record-state.js";
import {
  type FinishIntent,
  intentDigest,
  type SessionRecord,
} from "./request.js";
import { type Actual, summarizeEffort } from "./time.js";

export type PublishedRecord = { path: string; sha256: string };

export async function prepareRecordEvidence(
  root: string,
  intent: FinishIntent,
) {
  const { record } = intent;
  if (!record || intent.action !== "commit")
    throw new Error("Finish publication requires a committed session record.");
  if (!(await lstat(root)).isDirectory() || (await realpath(root)) !== root)
    throw new Error("Finish requires a resolved ordinary academic root.");
  const research = "meeting" in record.scope ? record.scope : undefined;
  if ("researchProject" in intent.target !== (research !== undefined))
    throw new Error("Finish record scope does not match its target.");
  if (research && intent.kind === "final-review")
    throw new Error("Finish Final Review requires a Module past-paper record.");
  const area = research
    ? `20 Supervisor Meetings/${research.meeting}/${research.area}`
    : `70 Learning/${record.scope.area}`;
  const home = `${area}/records`;
  const directory = await recordDirectory(root, home);
  await requireRecordAuthority(root, intent);
  const moduleScope =
    "units" in record.scope
      ? await requireModuleRecordScope(root, intent, record, record.scope)
      : undefined;
  const artifactFolders =
    "unit" in record.scope ? [record.scope.unit] : (moduleScope?.folders ?? []);
  const sources = research
    ? await researchRecordSources(root, area, research, record.sources)
    : record.sources;
  await verifyRecordEvidence(root, area, artifactFolders, record);
  return { record, research, area, home, directory, sources, moduleScope };
}

async function registeredFinalTaskMatches(
  root: string,
  stateRoot: string,
  intent: FinishIntent,
  moduleScope: Awaited<ReturnType<typeof requireModuleRecordScope>> | undefined,
): Promise<boolean> {
  const { record, task, target } = intent;
  const attempt = record?.studyEvidence === "attempted";
  if (
    (intent.kind !== "final-review" && !attempt) ||
    !("module" in target) ||
    !task ||
    !("taskId" in task) ||
    !record ||
    !moduleScope?.paper
  )
    return false;
  const { paper, finals } = moduleScope;
  const register = await createModuleTaskRegisterStore({
    ...target,
    moduleRoot: root,
    stateRoot,
  })
    .read()
    .catch(() => undefined);
  if (register?.listId !== task.listId) return false;
  const rows = register.tasks.filter(({ taskId }) => taskId === task.taskId);
  const [row] = rows;
  if (!row || rows.length !== 1 || row.status === "cancelled") return false;
  const selection = classifyFinalTask(
    finals,
    paper,
    row.title,
    row.provenance?.assessment,
  );
  return attempt
    ? acceptsFinalAttemptTask(selection)
    : acceptsFinalReviewTask(
        selection,
        "target" in record.scope && record.scope.target === paper.questions,
      );
}

async function requireOpenTask(
  root: string,
  stateRoot: string,
  { listId, taskId }: NonNullable<SessionRecord["openTask"]>,
  research: boolean,
) {
  const register = await createJsonTaskRegisterStore({
    targetRoot: root,
    stateRoot,
    registerPath: research
      ? researchProjectControlPaths.taskRegister
      : taskRegisterPath,
    provenanceKeys: research
      ? researchTaskProvenanceKeys
      : moduleTaskProvenanceKeys,
  })
    .read()
    .catch(() => undefined);
  if (
    register?.listId !== listId ||
    !register.tasks.some(
      (row) => row.taskId === taskId && row.status === "open",
    )
  )
    throw new FinishProblem(
      "pending",
      "record-open-task-unverified",
      "Confirm the exact open Task and list in the selected target register. Resume after reconciling the register, or correct this unallocated record with its exact supersedes digest.",
    );
}

export async function publishRecord(input: {
  root: string;
  stateRoot: string;
  intent: FinishIntent;
  previous?: PublishedRecord;
  previousDigest?: string | undefined;
  existing?: PublishedRecord;
}): Promise<PublishedRecord> {
  const { root, intent, existing } = input;
  const legacy = intent.retirement?.predecessor;
  const previous = legacy ?? input.previous;
  const { record, research, area, home, directory, sources, moduleScope } =
    await prepareRecordEvidence(root, intent);
  const previousDigest = legacy
    ? undefined
    : (input.previousDigest ?? intent.supersedes);
  const priorNumber =
    previous && numberedRecordId(posix.basename(previous.path));
  if (
    previous &&
    (!priorNumber ||
      posix.dirname(previous.path) !== home ||
      (!previousDigest && !legacy))
  )
    throw new Error(
      "Finish correction must supersede a record in its own activity area.",
    );
  const digest = intentDigest(intent);

  const state = await openRecordState(root, input.stateRoot);
  try {
    const { database } = state;
    const lookup = database.prepare(
      "SELECT path, sha256, published, verified, mapBefore FROM publications WHERE root = ? AND digest = ?",
    );
    let allocation = lookup.get(root, digest) as RecordAllocation | undefined;
    const render = (includeFinalTask: boolean) =>
      renderRecord(
        intent,
        record,
        sources,
        priorNumber,
        digest,
        moduleScope,
        includeFinalTask,
      );
    const pinnedHash = allocation?.sha256 ?? existing?.sha256;
    const includeFinalTask =
      (intent.kind === "final-review" ||
        record.studyEvidence === "attempted") &&
      (pinnedHash !== undefined ||
        (await registeredFinalTaskMatches(
          root,
          input.stateRoot,
          intent,
          moduleScope,
        )));
    let body = render(includeFinalTask);
    let bodyHash = sha256(body);
    if (
      pinnedHash !== undefined &&
      includeFinalTask &&
      bodyHash !== pinnedHash
    ) {
      body = render(false);
      bodyHash = sha256(body);
    }
    if (
      existing &&
      (existing.sha256 !== bodyHash ||
        (allocation && existing.path !== allocation.path))
    )
      throw new Error(
        "Finish journal and record publication disagree. Inspect the record before retrying.",
      );
    const verifyPredecessor = async () => {
      if (!previous || !priorNumber) return;
      const renames =
        area === "70 Learning/40 Past Papers"
          ? await readRecordRenames(root, moduleScope?.finals)
          : undefined;
      if (legacy) {
        const prior = locatedRecord(
          legacy.path,
          await recordText(root, legacy.path),
          renames,
        );
        const earlier = recordIdentity(
          prior?.fields ?? {},
          true,
          moduleScope?.finals,
        );
        const later = recordIdentity(
          readRecordHeader(body)?.fields ?? {},
          true,
          moduleScope?.finals,
        );
        if (
          !prior ||
          "task_disposition" in prior.fields ||
          earlier.questions !== moduleScope?.paper?.questions ||
          earlier.mode !== later.mode ||
          (prior.fields.task_list_id !== undefined &&
            prior.fields.task_list_id !== intent.task?.listId) ||
          (prior.fields.task_id !== undefined &&
            prior.fields.task_id !==
              (intent.task && "taskId" in intent.task
                ? intent.task.taskId
                : undefined)) ||
          prior.fields.study_evidence === "reviewed" ||
          prior.fields.study_evidence === "attempted"
        )
          throw new Error(
            "Select exact legacy retirement evidence for the same paper, mode and Task.",
          );
      }
      await verifySupersededRecord(
        root,
        directory,
        previous,
        previousDigest,
        priorNumber,
        body,
        area === "70 Learning/40 Past Papers",
        moduleScope?.finals ?? [],
        renames,
      );
    };
    await verifyPredecessor();
    const currentMap = research
      ? await recordText(root, researchMapPath)
      : null;
    if (!allocation) {
      if (existing)
        throw new Error(
          "Finish record recovery evidence is missing. Restore it before replaying the record.",
        );
      if (moduleScope?.missingIssuedQuestions)
        throw new FinishProblem(
          "pending",
          "record-issued-questions-required",
          "Include the exact issued questions with a locator. The Source Map must identify the questions for the selected tutorial or exercise set.",
        );
      if (record.openTask)
        await requireOpenTask(
          root,
          input.stateRoot,
          record.openTask,
          Boolean(research),
        );
      const { latest } = database
        .prepare(
          "SELECT MAX(sequence) AS latest FROM publications WHERE root = ? AND area = ?",
        )
        .get(root, area) as { latest: number | null };
      let last = latest ?? 0;
      for await (const entry of await opendir(directory)) {
        const id = numberedRecordId(entry.name);
        if (id === undefined) continue;
        if (!entry.isFile())
          throw new Error(
            `Finish found a non-ordinary numbered record: ${entry.name}.`,
          );
        last = Math.max(last, Number(id));
      }
      const sequence = last + 1;
      if (sequence > 9999)
        throw new Error("Finish record numbering is exhausted in this area.");
      const path = `${home}/${String(sequence).padStart(4, "0")}-${slug(intent.title)}.md`;
      if (research && currentMap !== null)
        projectRecordLink(currentMap, research, path);
      database
        .prepare(
          "INSERT INTO publications (root, digest, area, sequence, path, sha256, mapBefore) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(root, digest, area, sequence, path, bodyHash, currentMap);
      allocation = lookup.get(root, digest) as RecordAllocation | undefined;
      if (!allocation || allocation.mapBefore !== currentMap)
        throw new Error(
          "Finish could not verify its private publication preparation.",
        );
    }
    const { path } = allocation;
    if (posix.dirname(path) !== home || allocation.sha256 !== bodyHash)
      throw new Error(
        "Finish record identity changed. Inspect the private publication evidence.",
      );
    const reportDrift = () =>
      new Error(
        `Finish record differs from the published bytes at ${path}. Preserve the file and reconcile before retrying.`,
      );
    const recordName = posix.basename(path);
    const number = numberedRecordId(recordName);
    if (number === undefined) throw reportDrift();
    const verifyNumber = async () => {
      for await (const entry of await opendir(directory)) {
        const other = numberedRecordId(entry.name);
        if (
          other !== undefined &&
          entry.name !== recordName &&
          recordNumberKey(other) === recordNumberKey(number)
        )
          throw new Error(
            `Finish record number is already in use at ${path}. Preserve both files and reconcile before retrying.`,
          );
      }
    };
    const exactReadback = async () => {
      if ((await recordText(root, path).catch(() => undefined)) !== body)
        throw reportDrift();
      await verifyNumber();
      await verifyPredecessor();
    };
    return await withPublisher(state.directory, async (publisher) => {
      const destination = join(root, path);
      if (
        !allocation.published &&
        !existing &&
        !(await optionalLstat(destination))
      ) {
        await stageExclusive(
          publisher,
          destination,
          (file) => file.writeFile(body, "utf8"),
          async (staged) => {
            await requireRecordAuthority(root, intent);
            await verifyNumber();
            await verifyPredecessor();
            if (
              (await recordText(root, `${home}/${posix.basename(staged)}`)) !==
              body
            )
              throw reportDrift();
          },
        );
      }
      await exactReadback();
      if (!allocation.published) {
        const handle = await open(
          directory,
          constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
        );
        try {
          await handle.sync();
        } finally {
          await handle.close();
        }
        database
          .prepare(
            "UPDATE publications SET published = 1 WHERE root = ? AND digest = ?",
          )
          .run(root, digest);
      }
      if (research) {
        const map = join(root, researchMapPath);
        const current = await recordText(root, researchMapPath);
        const linked = projectRecordLink(current, research, path) === current;
        if (allocation.verified || existing) {
          if (!linked)
            throw new Error(
              "Finish Research Map links have drifted. Restore the exact meeting, unit and record links before retrying.",
            );
        } else {
          let before = allocation.mapBefore;
          if (before === null)
            throw new Error(
              "Finish Research Map recovery preimage is missing.",
            );
          let after = projectRecordLink(before, research, path);
          const changed = current !== before && current !== after;
          if (changed) {
            await requireNoPendingExchange(map);
            if (!linked) {
              before = current;
              after = projectRecordLink(current, research, path);
              database
                .prepare(
                  "UPDATE publications SET mapBefore = ? WHERE root = ? AND digest = ?",
                )
                .run(before, root, digest);
              const saved = lookup.get(root, digest) as
                | RecordAllocation
                | undefined;
              if (saved?.mapBefore !== before)
                throw new Error(
                  "Finish could not verify its Research Map recovery preimage.",
                );
            }
          }
          if (!linked || !changed) {
            await requireRecordAuthority(root, intent);
            await replaceText(publisher, map, before, after);
          }
          const observed = await recordText(root, researchMapPath);
          if (projectRecordLink(observed, research, path) !== observed)
            throw new Error(
              "Finish could not verify the Research Map links. Inspect the map and retry the same intent.",
            );
        }
        await exactReadback();
      }
      await requireRecordAuthority(root, intent);
      if (!allocation.verified) {
        database
          .prepare(
            "UPDATE publications SET verified = 1 WHERE root = ? AND digest = ?",
          )
          .run(root, digest);
      }
      return { path, sha256: bodyHash };
    });
  } finally {
    state.database.close();
  }
}

async function verifySupersededRecord(
  root: string,
  directory: string,
  previous: PublishedRecord,
  digest: string | undefined,
  priorNumber: string,
  replacement: string,
  pastPapers: boolean,
  papers: readonly PaperBinding[],
  renames?: RecordRenames,
) {
  const source = await recordText(root, previous.path);
  if (
    sha256(source) !== previous.sha256 ||
    (digest !== undefined &&
      !source.endsWith(`<!-- academic-finish: ${digest} -->\n`))
  )
    throw new Error(
      "Finish correction could not verify the superseded record. Preserve it and inspect the prior receipt.",
    );
  const number = recordNumberKey(priorNumber);
  const peers: NumberedRecord[] = [];
  for await (const entry of await opendir(directory)) {
    const sibling = numberedRecordId(entry.name);
    if (
      sibling === undefined ||
      recordNumberKey(sibling) !== number ||
      entry.name === posix.basename(previous.path)
    )
      continue;
    const path = `${posix.dirname(previous.path)}/${entry.name}`;
    const body = await recordText(root, path);
    const fields = locatedRecord(path, body, renames)?.fields;
    const trustedLegacy = fields && !body.includes("<!-- academic-finish:");
    peers.push({
      path,
      number,
      ...(trustedLegacy && { sha256: sha256(body) }),
      identity: trustedLegacy ? recordIdentity(fields, pastPapers, papers) : {},
    });
  }
  if (!pastPapers && peers.length === 0) return;
  peers.push({
    path: previous.path,
    number,
    identity: recordIdentity(
      locatedRecord(previous.path, source, renames)?.fields ?? {},
      pastPapers,
      papers,
    ),
  });
  const resolution = resolveRecordReplacement(
    recordIdentity(
      readRecordHeader(replacement)?.fields ?? {},
      pastPapers,
      papers,
    ),
    groupNumberedRecords(peers).get(number) ?? [],
  );
  if (
    !("predecessor" in resolution) ||
    resolution.predecessor.path !== previous.path
  )
    throw new FinishProblem(
      "conflict",
      "record-supersession-ambiguous",
      "Reconcile the numbered predecessors with the exact Finish receipt before retrying the correction.",
    );
}

function renderRecord(
  intent: FinishIntent,
  record: SessionRecord,
  sources: SessionRecord["sources"],
  supersedes: string | undefined,
  digest: string,
  moduleScope: Awaited<ReturnType<typeof requireModuleRecordScope>> | undefined,
  includeFinalTask: boolean,
) {
  const { scope } = record;
  const research = "meeting" in scope;
  const finalReview = intent.kind === "final-review";
  const retirement = intent.retirement;
  const studyEvidence = retirement?.studyEvidence ?? record.studyEvidence;
  const finalAttempt =
    studyEvidence !== undefined &&
    intent.kind === "past-assessment" &&
    moduleScope?.paper !== undefined;
  const header = {
    date: intent.date,
    ...(research
      ? {
          meeting: scope.meeting,
          activity: scope.area === "10 Learning" ? "learning" : "exercise",
          unit: scope.unit,
          basis: scope.basis,
        }
      : {
          ...(!moduleScope?.exerciseSet && scope.units.length === 1
            ? { unit: scope.units[0] }
            : { units: scope.units }),
          target:
            finalReview || finalAttempt
              ? moduleScope?.paper?.title
              : (scope.target ?? intent.title),
          ...(finalReview || finalAttempt
            ? {
                mode: finalReview ? "final-review" : "final-attempt",
                ...((retirement || includeFinalTask) &&
                intent.task &&
                "taskId" in intent.task
                  ? {
                      task_id: intent.task.taskId,
                      ...(studyEvidence !== undefined &&
                        !retirement && {
                          task_list_id: intent.task.listId,
                        }),
                    }
                  : {}),
              }
            : {}),
        }),
    ...(studyEvidence && { study_evidence: studyEvidence }),
    ...(retirement &&
      intent.task && {
        task_disposition: "administrative-retirement",
        retirement_action: retirement.action,
        retirement_authority: retirement.ownerRef,
        task_list_id: intent.task.listId,
      }),
    ...(sources.length > 0 || research ? { sources } : {}),
    kind:
      record.unaided && !finalReview && !finalAttempt
        ? "understanding"
        : "session",
    status: record.status,
    ...(supersedes ? { supersedes } : {}),
  };
  const taskId =
    intent.task && "taskId" in intent.task ? intent.task.taskId : undefined;
  const closeout = [
    ...(research
      ? [
          `- Finish session: ${intent.sessionId}`,
          `- Finish activity: ${intent.activityId}`,
        ]
      : []),
    `- Actual effort: ${intent.actual?.kind ?? "unknown"}`,
    ...(research && taskId ? [`- Bound Task: ${taskId}`] : []),
  ];
  if (intent.actual) closeout.push(...actualWorkEvidence(intent.actual));
  if (record.openTask) {
    const { listId, taskId } = record.openTask;
    const identity = JSON.stringify({ listId, taskId }).replaceAll(
      "`",
      "\\u0060",
    );
    closeout.push(`- Open Task in mounted register: \`${identity}\``);
  }
  const artifacts = record.artifacts.map(
    ({ path, sha256, role, inspected }) =>
      `- ${path} — ${role}${inspected ? ", inspected" : ""}, SHA-256 ${sha256}`,
  );
  return [
    `---\n${stringify(header, { lineWidth: 0 })}---`,
    `# ${intent.title}`,
    `## ${research ? "Work completed" : "Coverage"}\n\n${record.covered}`,
    ...(research ? [`Research Map thread: ${scope.thread}`] : []),
    `## Artifacts\n\n${artifacts.length ? artifacts.join("\n") : "None recorded."}`,
    ...(record.unaided
      ? [
          `## ${research ? "What landed" : "Demonstrated unaided"}\n\n${record.unaided}`,
        ]
      : []),
    `## Unresolved\n\n${record.outstanding.length ? record.outstanding.map((item) => `- ${item}`).join("\n") : "None recorded."}`,
    `## Next\n\n${record.next}`,
    ...(research || intent.actual || record.openTask
      ? [`## Evidence and closeout\n\n${closeout.join("\n")}`]
      : []),
    `<!-- academic-finish: ${digest} -->\n`,
  ].join("\n\n");
}

function actualWorkEvidence(actual: Actual) {
  const effort = summarizeEffort([{ activityId: "record", actual }]);
  const source =
    actual.kind === "reported"
      ? "owner-reported"
      : actual.kind === "estimated"
        ? actual.basis.source
        : undefined;
  return [
    ...effort.intervals.map((interval) => {
      const provenance =
        interval.kind === "measured" ? interval.evidence.source : source;
      return `- Actual interval: ${interval.start} to ${interval.end} (${interval.timezone}, ${provenance})`;
    }),
    ...effort.unplaced.map(
      ({ date, timezone, minutes }) =>
        `- Actual duration: ${minutes} min on ${date} (${timezone}, ${source}, unplaced)`,
    ),
    ...(effort.ambiguities.length
      ? ["- Actual effort has unresolved overlap. Inspect the Finish receipt."]
      : []),
  ];
}

function slug(title: string) {
  return (
    title
      .normalize("NFKD")
      .toLowerCase()
      .replace(/\p{M}/gu, "")
      .replace(/[^a-z\d]+/gu, "-")
      .slice(0, 100)
      .replace(/^-|-$/gu, "") || "session"
  );
}
