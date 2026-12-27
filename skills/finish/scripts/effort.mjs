import { createHash } from "node:crypto";
import { stdin } from "node:process";

const continuitySeconds = 900;
const limits = {
  bytes: 256 * 1024,
  turns: 1_024,
  activities: 128,
  intervals: 128,
  spanSeconds: 25 * 60 * 60,
  weekSeconds: 7 * 24 * 60 * 60,
};

function requireInput(condition, code = "INVALID_PROJECTION") {
  if (!condition) throw new Error(code);
}

function object(value, keys) {
  requireInput(
    value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => keys.includes(key)),
  );
  return value;
}

function list(value, max) {
  requireInput(Array.isArray(value) && value.length <= max);
  return value;
}

function identifier(value) {
  requireInput(
    typeof value === "string" &&
      /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(value),
  );
  return value;
}

function second(value) {
  requireInput(
    Number.isSafeInteger(value) && value >= 0 && value <= 253_402_300_799,
  );
  return value;
}

function span({ start, end }) {
  second(start);
  second(end);
  requireInput(start < end && end - start <= limits.spanSeconds);
  return { start, end };
}

function reference(prefix, ...ids) {
  const digest = createHash("sha256").update(JSON.stringify(ids)).digest("hex");
  return `${prefix}:${digest}`;
}

function parseTurn(value) {
  const { id, startedAt, completedAt, status, activityId, guided, closes } =
    object(value, [
      "id",
      "startedAt",
      "completedAt",
      "status",
      "activityId",
      "guided",
      "closes",
    ]);
  requireInput(
    guided === undefined ||
      (guided === true && activityId !== undefined && status === "completed"),
  );
  requireInput(closes === undefined || closes !== activityId);
  const start = startedAt == null ? null : second(startedAt);
  const end = completedAt == null ? null : second(completedAt);
  requireInput(start === null || end === null || start <= end);
  return {
    id: identifier(id),
    start,
    end,
    status: identifier(status),
    guided: guided === true,
    closes: closes === undefined ? undefined : identifier(closes),
    activityId: activityId === undefined ? undefined : identifier(activityId),
  };
}

function parseManual(value, timezone) {
  const { activityId, kind, intervals, ref, date, minutes, overlap } = object(
    value,
    ["activityId", "kind", "intervals", "ref", "date", "minutes", "overlap"],
  );
  identifier(activityId);
  if (kind === "reported") {
    requireInput(
      intervals === undefined &&
        typeof date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/u.test(date) &&
        date >= "0001-01-01" &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date &&
        Number.isFinite(minutes) &&
        minutes >= 0 &&
        minutes <= 1_500 &&
        (overlap === undefined || ["disjoint", "uncertain"].includes(overlap)),
    );
    return {
      activityId,
      reported: {
        kind,
        date,
        timezone,
        minutes,
        ownerTurn: identifier(ref),
        overlap,
      },
      spans: [],
    };
  }

  requireInput(
    date === undefined && minutes === undefined && overlap === undefined,
  );
  requireInput(["measured", "retrospective"].includes(kind));
  if (kind === "retrospective") identifier(ref);
  else requireInput(ref === undefined);
  const spans = list(intervals, limits.intervals).map((value) => {
    const fields =
      kind === "measured"
        ? ["start", "end", "source", "ref"]
        : ["start", "end"];
    const row = object(value, fields);
    const times = span(row);
    if (kind === "retrospective") return times;
    requireInput(["timer", "observed"].includes(row.source));
    return {
      ...times,
      evidence: { source: row.source, ref: identifier(row.ref) },
    };
  });
  requireInput(
    spans.length > 0 &&
      spans.reduce((seconds, row) => seconds + row.end - row.start, 0) <=
        limits.weekSeconds,
  );
  return { activityId, kind, ref, spans };
}

function compareKeys(left, right) {
  return left < right ? -1 : Number(left !== right);
}

function byTime(left, right) {
  return left.start - right.start || left.end - right.end;
}

function intersects(left, right) {
  return left.start < right.end && right.start < left.end;
}

function mergeSpans(spans) {
  const union = [];
  for (const { start, end } of spans.sort(byTime)) {
    const previous = union.at(-1);
    if (previous && start <= previous.end)
      previous.end = Math.max(previous.end, end);
    else union.push({ start, end });
  }
  return union;
}

function deliveryWindow(
  delivery,
  timeline,
  indexes,
  boundary,
  cutoff,
  gapLimit,
) {
  const first = indexes.get(delivery.startTurnId);
  const last = indexes.get(delivery.endTurnId);
  if (
    first === undefined ||
    last === undefined ||
    first < boundary ||
    last > cutoff ||
    first > last
  )
    return;

  const start = timeline[first].start;
  const end = timeline[last].end;
  if (end === null || end <= start || end - start > limits.spanSeconds) return;
  if (
    timeline
      .slice(0, first)
      .some((turn) => turn.occupiedUntil > start || turn.start === start) ||
    (timeline[last + 1] && timeline[last + 1].start < end)
  )
    return;

  for (let index = first; index <= last; index++) {
    const turn = timeline[index];
    if (
      turn.conflict ||
      turn.activityId !== delivery.activityId ||
      turn.guided ||
      (index !== first && turn.closes) ||
      turn.status !== "completed" ||
      turn.end === null ||
      timeline[index + 1]?.start === turn.start
    )
      return;
    if (index > first) {
      const gap = turn.start - timeline[index - 1].end;
      if (gap < 0 || gap > gapLimit) return;
    }
  }
  return { start, end };
}

function turnVersions(copies) {
  const rows = [...copies.values()];
  const resolved = rows.filter(
    ({ status, end }) =>
      ["completed", "failed", "interrupted"].includes(status) && end !== null,
  );
  const terminal = resolved[0];
  const bounded = ({ start }) =>
    start !== null && resolved.some((turn) => turn.start === start);
  if (
    resolved.length === 1 &&
    terminal.start !== null &&
    rows.every(
      (turn) =>
        turn === terminal ||
        (turn.status === "inProgress" &&
          turn.end === null &&
          turn.start === terminal.start &&
          turn.activityId === terminal.activityId &&
          turn.closes === terminal.closes),
    )
  )
    return [{ ...terminal, conflict: false, occupiedUntil: terminal.end }];

  const occupiedUntil = Math.max(
    ...rows.map((turn) => turn.end ?? (bounded(turn) ? -Infinity : Infinity)),
  );
  return rows.map((turn) => ({
    ...turn,
    conflict: rows.length > 1,
    occupiedUntil,
  }));
}

function project(input) {
  const {
    threadId,
    timezone,
    turns,
    activityIds = [],
    interruptions = [],
    manual = [],
    gapSeconds = continuitySeconds,
    sessionStartTurnId,
    sessionEndTurnId,
    deliveries = [],
  } = object(input, [
    "threadId",
    "timezone",
    "turns",
    "activityIds",
    "interruptions",
    "manual",
    "gapSeconds",
    "sessionStartTurnId",
    "sessionEndTurnId",
    "deliveries",
  ]);
  identifier(threadId);
  requireInput(
    typeof timezone === "string" &&
      timezone.length <= 128 &&
      !/^[+-]/u.test(timezone),
  );
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    requireInput(false);
  }
  requireInput(
    Number.isInteger(gapSeconds) && gapSeconds > 0 && gapSeconds <= 3_600,
  );
  if (sessionStartTurnId !== undefined) identifier(sessionStartTurnId);
  if (sessionEndTurnId !== undefined) identifier(sessionEndTurnId);

  const activities = new Set(
    list(activityIds, limits.activities).map(identifier),
  );
  const versions = new Map();
  for (const turn of list(turns, limits.turns).map(parseTurn)) {
    const copies = versions.get(turn.id) ?? new Map();
    copies.set(JSON.stringify(turn), turn);
    versions.set(turn.id, copies);
  }
  const timeline = [...versions.values()]
    .flatMap(turnVersions)
    .sort(
      (a, b) =>
        (a.start ?? Infinity) - (b.start ?? Infinity) ||
        compareKeys(a.id, b.id) ||
        compareKeys(JSON.stringify(a), JSON.stringify(b)),
    );

  const boundaryId =
    sessionStartTurnId ?? timeline.find((turn) => turn.activityId)?.id;
  const boundary = timeline.findIndex((turn) => turn.id === boundaryId);
  const cutoff =
    sessionEndTurnId === undefined
      ? timeline.length - 1
      : timeline.findIndex((turn) => turn.id === sessionEndTurnId);
  const activityEnd = cutoff < 0 ? timeline.length : cutoff + 1;
  for (const turn of timeline.slice(Math.max(0, boundary), activityEnd)) {
    if (turn.activityId) activities.add(turn.activityId);
  }
  const sessionId = boundaryId
    ? reference("codex-session", threadId, boundaryId)
    : null;
  const parked = [];
  const wireSpan = ({ start, end }) => ({
    start: new Date(start * 1_000).toISOString(),
    end: new Date(end * 1_000).toISOString(),
    timezone,
  });
  function park(reason, activityId, window) {
    parked.push({
      reason,
      ...(activityId ? { activityId } : {}),
      ...(window ? wireSpan(window) : {}),
    });
  }

  const breaks = list(interruptions, limits.intervals).map((value) =>
    span(object(value, ["start", "end"])),
  );
  const explicit = new Map();
  const claims = [];
  for (const entry of list(manual, limits.activities).map((value) =>
    parseManual(value, timezone),
  )) {
    requireInput(!explicit.has(entry.activityId));
    activities.add(entry.activityId);
    explicit.set(entry.activityId, entry);
    const unique = new Map(
      entry.spans.map((row) => [JSON.stringify(row), row]),
    );
    for (const row of unique.values())
      claims.push({ ...row, activityId: entry.activityId });
  }
  claims.sort(
    (a, b) => byTime(a, b) || compareKeys(a.activityId, b.activityId),
  );
  const accepted = new Map();
  let furthestClaimEnd = -Infinity;
  for (const [index, claim] of claims.entries()) {
    const following = claims[index + 1];
    if (
      claim.start < furthestClaimEnd ||
      (following && claim.end > following.start)
    ) {
      park("overlapping-allocation", claim.activityId, claim);
    } else if (breaks.some((gap) => intersects(claim, gap))) {
      park("allocation-interruption", claim.activityId, claim);
    } else {
      const slices = accepted.get(claim.activityId) ?? [];
      slices.push({
        ...wireSpan(claim),
        ...(claim.evidence ? { evidence: claim.evidence } : {}),
      });
      accepted.set(claim.activityId, slices);
    }
    furthestClaimEnd = Math.max(furthestClaimEnd, claim.end);
  }

  const selected = new Map();
  for (const value of list(deliveries, limits.intervals)) {
    const row = object(value, ["activityId", "startTurnId", "endTurnId"]);
    const selection = [
      identifier(row.activityId),
      identifier(row.startTurnId),
      identifier(row.endTurnId),
    ];
    selected.set(JSON.stringify(selection), row);
    activities.add(row.activityId);
  }
  requireInput(activities.size <= limits.activities);

  let timelineProblem;
  if (boundary < 0 && boundaryId) timelineProblem = "missing-boundary";
  else if (boundary >= 0 && timeline[boundary].conflict)
    timelineProblem = "conflicting-boundary";
  else if (
    sessionEndTurnId !== undefined &&
    (boundary < 0 || cutoff < boundary)
  )
    timelineProblem = "missing-or-reversed-end";
  else if (timeline[cutoff]?.conflict && sessionEndTurnId !== undefined)
    timelineProblem = "conflicting-end";
  else if (timeline.some((turn) => turn.start === null))
    timelineProblem = "unplaced-turn";
  if (timelineProblem) park(timelineProblem);

  const inferredGapLimit = Math.min(gapSeconds, continuitySeconds);
  const deliveredActivities = new Set();
  const deliveryClaims = [];
  const indexes = new Map(timeline.map((turn, index) => [turn.id, index]));
  for (const [key, delivery] of [...selected].sort(([a], [b]) =>
    compareKeys(a, b),
  )) {
    const { activityId, startTurnId, endTurnId } = delivery;
    deliveredActivities.add(activityId);
    if (explicit.has(activityId)) {
      park("manual-allocation", activityId);
      continue;
    }
    const window =
      !timelineProblem &&
      boundary >= 0 &&
      deliveryWindow(
        delivery,
        timeline,
        indexes,
        boundary,
        cutoff,
        inferredGapLimit,
      );
    if (!window) {
      park("invalid-delivery", activityId);
      continue;
    }
    deliveryClaims.push({
      ...window,
      activityId,
      key,
      evidence: {
        source: "observed",
        ref: reference(
          "codex-delivery",
          threadId,
          startTurnId,
          "startedAt",
          endTurnId,
          "completedAt",
        ),
      },
    });
  }
  deliveryClaims.sort((a, b) => byTime(a, b) || compareKeys(a.key, b.key));
  const allocated = mergeSpans([...breaks, ...claims]);
  const delivered = [];
  let furthestDeliveryEnd = -Infinity;
  for (const [index, claim] of deliveryClaims.entries()) {
    const following = deliveryClaims[index + 1];
    if (
      claim.start < furthestDeliveryEnd ||
      (following && claim.end > following.start) ||
      allocated.some((gap) => intersects(claim, gap))
    ) {
      park("contested-delivery", claim.activityId, claim);
    } else {
      delivered.push(claim);
      const slices = accepted.get(claim.activityId) ?? [];
      slices.push({ ...wireSpan(claim), evidence: claim.evidence });
      accepted.set(claim.activityId, slices);
    }
    furthestDeliveryEnd = Math.max(furthestDeliveryEnd, claim.end);
  }

  const excluded = mergeSpans([...allocated, ...delivered]);
  const inferred = new Map();
  let engineUntil = Math.max(
    -Infinity,
    ...timeline
      .slice(0, Math.max(0, boundary))
      .map((turn) => turn.occupiedUntil),
  );
  if (!timelineProblem && boundary >= 0) {
    let guidedEstablished = false;
    for (let index = boundary; index < cutoff; index++) {
      const earlier = timeline[index];
      const later = timeline[index + 1];
      const { activityId } = earlier;
      const sameActivity = activityId && activityId === later.activityId;
      const closes =
        earlier.guided &&
        guidedEstablished &&
        activityId === later.closes &&
        ["completed", "inProgress"].includes(later.status);
      const guidedPair = earlier.guided && later.guided && sameActivity;
      const startField = earlier.guided ? "startedAt" : "completedAt";
      const window = {
        start: earlier.guided ? earlier.start : earlier.end,
        end: later.start,
      };
      const priorEngineUntil = engineUntil;
      engineUntil = Math.max(engineUntil, earlier.occupiedUntil);
      guidedEstablished = false;
      if (window.start === null || window.start >= window.end) continue;
      if (
        timeline[index - 1]?.start === earlier.start ||
        timeline[index + 2]?.start === later.start
      ) {
        park("simultaneous-turns", sameActivity && activityId, window);
      } else if (earlier.conflict || later.conflict)
        park("conflicting-turn", sameActivity && activityId, window);
      else if (
        earlier.status !== "completed" ||
        earlier.end === null ||
        (!closes && (later.status !== "completed" || later.end === null))
      ) {
        park("unresolved-turn", sameActivity && activityId, window);
      } else if (!sameActivity && !closes) {
        park(
          activityId && later.activityId
            ? "activity-change"
            : "unattributed-turn",
          undefined,
          window,
        );
      } else if (!closes && earlier.guided !== later.guided)
        park("mode-change", activityId, window);
      else if (
        earlier.guided
          ? window.start < priorEngineUntil || earlier.end > window.end
          : window.start < engineUntil
      )
        park("engine-overlap", activityId, window);
      else if (
        window.end - window.start >
        (earlier.guided ? inferredGapLimit : gapSeconds)
      )
        park("gap-limit", activityId, window);
      else if (explicit.has(activityId))
        park("manual-allocation", activityId, window);
      else if (deliveredActivities.has(activityId))
        park("delivery-allocation", activityId, window);
      else {
        const inactive = excluded
          .filter((gap) => intersects(gap, window))
          .map((gap) => ({
            start: Math.max(gap.start, window.start),
            end: Math.min(gap.end, window.end),
          }));
        const inactiveSeconds = inactive.reduce(
          (seconds, gap) => seconds + gap.end - gap.start,
          0,
        );
        if (inactiveSeconds >= window.end - window.start)
          park("inactive-gap", activityId, window);
        else {
          const basis = inferred.get(activityId) ?? {
            source: "codex-events",
            anchors: [],
            inactive: [],
          };
          basis.anchors.push({
            ...wireSpan(window),
            startRef: reference(
              "codex-event",
              threadId,
              earlier.id,
              startField,
            ),
            endRef: reference("codex-event", threadId, later.id, "startedAt"),
          });
          basis.inactive.push(...inactive.map(wireSpan));
          inferred.set(activityId, basis);
          guidedEstablished = Boolean(guidedPair);
        }
      }
    }
  }

  const results = [...activities].sort().map((activityId) => {
    const owner = explicit.get(activityId);
    const spans = accepted.get(activityId);
    const basis = inferred.get(activityId);
    let actual = { kind: "unknown" };
    if (owner?.reported) actual = owner.reported;
    else if (
      spans &&
      deliveredActivities.has(activityId) &&
      !owner &&
      spans.reduce(
        (sum, row) =>
          sum + (Date.parse(row.end) - Date.parse(row.start)) / 1_000,
        0,
      ) > limits.weekSeconds
    )
      park("evidence-limit", activityId);
    else if (spans && owner?.kind !== "retrospective")
      actual = { kind: "measured", intervals: spans };
    else if (spans)
      actual = {
        kind: "estimated",
        basis: { source: "retrospective", ref: owner.ref, intervals: spans },
      };
    else if (
      basis &&
      (basis.anchors.length > limits.intervals ||
        basis.inactive.length > limits.intervals)
    ) {
      park("evidence-limit", activityId);
    } else if (basis) actual = { kind: "estimated", basis };
    return { activityId, actual };
  });
  return { schemaVersion: 1, sessionId, activities: results, parked };
}

async function readProjection() {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of stdin) {
    bytes += chunk.length;
    requireInput(bytes <= limits.bytes, "PROJECTION_TOO_LARGE");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
  } catch {
    throw new Error("INVALID_PROJECTION");
  }
}

const [mode, reviewToken, ...extra] = process.argv.slice(2);
try {
  let result;
  if (mode === "local" && extra.length === 0) {
    const { readLocalEffort, orient, selectLocal } = await import(
      "./local-effort.mjs"
    );
    const selection =
      reviewToken === undefined ? undefined : await readProjection();
    const snapshot = await readLocalEffort();
    if (reviewToken === undefined) result = orient(snapshot);
    else if (reviewToken === snapshot.token)
      result = project(selectLocal(snapshot, selection));
    else throw new Error("LOCAL_EVIDENCE_CHANGED");
  } else {
    requireInput(mode === undefined);
    result = project(await readProjection());
  }
  process.stdout.write(`${JSON.stringify(result)}\n`);
} catch (error) {
  const code =
    mode === "local"
      ? error.message === "LOCAL_EVIDENCE_CHANGED"
        ? error.message
        : "LOCAL_EVIDENCE_UNAVAILABLE"
      : error.message === "PROJECTION_TOO_LARGE"
        ? error.message
        : "INVALID_PROJECTION";
  process.stderr.write(`${JSON.stringify({ error: code })}\n`);
  process.exitCode = 1;
}
