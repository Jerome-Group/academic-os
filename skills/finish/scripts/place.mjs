import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const minute = 60_000;
const day = 1_440 * minute;
const maximumSpan = 25 * 60 * minute;
const maximumSlots = 128;
const snapshots = ["calendar", "nativeTasks", "reservations"];

function instant(value) {
  const parts =
    typeof value === "string" &&
    /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/u.exec(
      value,
    );
  assert(
    parts && parts[1] >= "0001-01-01" && parts[3] !== "-00:00",
    "Expected a timestamp with known offset",
  );
  const civil = new Date(`${parts[1]}T00:00Z`);
  assert(
    Number.isFinite(+civil) && civil.toISOString().startsWith(parts[1]),
    "Invalid civil date",
  );
  return Date.parse(value);
}

function range({ start, end }) {
  const result = [instant(start), instant(end)];
  assert(result[0] < result[1], "Expected start before end");
  return result;
}

function merge(ranges, joinAdjacent = true) {
  const merged = [];
  for (const [start, end] of ranges.sort(([a], [b]) => a - b)) {
    const last = merged.at(-1);
    if (last && (start < last[1] || (joinAdjacent && start === last[1]))) {
      last[1] = Math.max(last[1], end);
    } else merged.push([start, end]);
  }
  return merged;
}

function available(windows, busy, earliest) {
  const free = [];
  let index = 0;
  for (const [start, end] of windows) {
    let cursor = Math.max(start, earliest);
    while (index < busy.length && busy[index][1] <= cursor) index++;
    while (index < busy.length && busy[index][0] < end) {
      const [from, to] = busy[index];
      if (cursor < from) free.push([cursor, from]);
      cursor = Math.max(cursor, to);
      if (cursor >= end) break;
      index++;
    }
    if (cursor < end) free.push([cursor, end]);
  }
  return free;
}

function nativeClock(timezone) {
  assert(
    typeof timezone === "string" && !/^[+-]/u.test(timezone),
    "Expected a named timezone",
  );
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const local = (at) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(at).map(({ type, value }) => [type, value]),
    );
    return Date.parse(
      `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`,
    );
  };
  const offset = (at) => local(at) - at;
  function editable(at) {
    const margin = 13 * 60 * minute;
    const shift = offset(at - margin) - offset(at + margin);
    return !(
      shift > 0 &&
      [at - shift, at + shift].some((other) => local(other) === local(at))
    );
  }
  function timestamp(at) {
    const minutes = offset(at) / minute;
    const pad = (n) => String(n).padStart(2, "0");
    const absolute = Math.abs(minutes);
    return `${new Date(local(at)).toISOString().slice(0, 16)}${minutes < 0 ? "-" : "+"}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
  }
  function slot(start, end) {
    const from = local(start);
    const to = local(end);
    const days = Math.floor(to / day) - Math.floor(from / day);
    if (
      offset(start) % minute !== 0 ||
      offset(end) % minute !== 0 ||
      !editable(start) ||
      !editable(end) ||
      end - start > maximumSpan ||
      to <= from ||
      !(days === 0 || (days === 1 && to - from < day))
    )
      return undefined;
    return { start: timestamp(start), end: timestamp(end), timezone };
  }
  return { timestamp, slot };
}

function firstSlot(start, end, length, slot) {
  const last = Math.min(start + maximumSpan, end - length);
  for (let at = start; at <= last; at += minute) {
    const interval = slot(at, at + length);
    if (interval) return interval;
  }
}

function splitSlots(free, duration, minimum, slot, finishBefore) {
  const limit = Math.min(maximumSlots, Math.floor(duration / minimum));
  const blocks = [];
  let capacity = 0;
  for (const [start, through] of free) {
    const end = Math.min(through, finishBefore);
    let length = Math.min(end - start, maximumSpan, duration);
    while (length >= minimum && !firstSlot(start, end, length, slot))
      length -= minute;
    if (length < minimum) continue;
    if (blocks.length === limit) {
      const shortest = blocks.reduce((a, b) => (a.length < b.length ? a : b));
      if (length <= shortest.length) continue;
      blocks.splice(blocks.indexOf(shortest), 1);
      capacity -= shortest.length;
    }
    blocks.push({ start, end, length });
    capacity += length;
    if (capacity < duration) continue;
    let remaining = duration;
    const intervals = blocks.map((block, i) => {
      const spare = (blocks.length - i - 1) * minimum;
      const part = Math.min(block.length, remaining - spare);
      remaining -= part;
      return firstSlot(block.start, block.end, part, slot);
    });
    if (intervals.every(Boolean)) return intervals;
  }
  return [];
}

function allocate(workingRanges, free, item, slot) {
  if (item.exact) {
    const [start, end] = item.exact;
    if (free.some(([from, to]) => from <= start && end <= to))
      return [slot(start, end)];
    return [];
  }
  const duration = item.minutes * minute;
  let contiguous;
  if (duration <= maximumSpan) {
    for (const [start, end] of free) {
      contiguous = firstSlot(start, end, duration, slot);
      if (contiguous) break;
    }
  }
  if (item.minimumMinutes) {
    const minimum = item.minimumMinutes * minute;
    const finishBefore = contiguous
      ? instant(contiguous.end) - minute
      : Infinity;
    const separated =
      workingRanges.length > free.length
        ? splitSlots(workingRanges, duration, minimum, slot, finishBefore)
        : [];
    const split = splitSlots(
      free,
      duration,
      minimum,
      slot,
      separated.length ? instant(separated.at(-1).end) - minute : finishBefore,
    );
    if (split.length) return split;
    if (separated.length) return separated;
  }
  return contiguous ? [contiguous] : [];
}

function plan({ timezone, now, availability, work }) {
  const clock = nativeClock(timezone);
  const at = instant(now);
  assert(Array.isArray(work) && work.length > 0, "Expected ordered work");
  const ids = new Set();
  const items = work.map((item) => {
    const { id, minutes, windows, exact, minimumMinutes } = item;
    assert(
      Object.keys(item).every((key) =>
        ["id", "minutes", "windows", "exact", "minimumMinutes"].includes(key),
      ),
      "Unsupported activity field",
    );
    assert(
      typeof id === "string" &&
        id.trim() === id &&
        id.length > 0 &&
        !ids.has(id),
      "Expected unique activity IDs",
    );
    ids.add(id);
    assert(
      Number.isInteger(minutes) && minutes > 0 && minutes <= 10_080,
      "Expected positive whole activity minutes",
    );
    assert(
      minimumMinutes === undefined ||
        (!exact &&
          Number.isInteger(minimumMinutes) &&
          minimumMinutes > 0 &&
          minimumMinutes <= minutes),
      "Invalid split minimum",
    );
    const native = (interval) => {
      const [start, end] = range(interval);
      assert(
        [start, end].every(
          (value, i) =>
            value % minute === 0 &&
            clock.timestamp(value).slice(0, 16) ===
              [interval.start, interval.end][i].slice(0, 16),
        ),
        "Window or exact interval does not match native wall-clock minutes",
      );
      if (interval.timezone !== undefined)
        assert(interval.timezone === timezone, "Interval timezone mismatch");
      return [start, end];
    };
    const searchWindows = windows.map(native);
    assert(
      searchWindows.every(([start, end]) => end - start <= maximumSpan),
      "Each working window must be at most 25 hours",
    );
    const fixed = exact === undefined ? undefined : native(exact);
    assert(
      !fixed ||
        (fixed[1] - fixed[0] === minutes * minute && clock.slot(...fixed)),
      "Exact interval has wrong duration or cannot be edited",
    );
    return {
      id,
      minutes,
      minimumMinutes,
      windows: merge(searchWindows, false),
      exact: fixed,
    };
  });
  const replacingTaskId = availability?.reservations?.replacingTaskId;
  if (replacingTaskId !== undefined)
    assert(
      items.length === 1 && items[0].id === replacingTaskId,
      "Replacement availability belongs to one exact Task",
    );
  const allWindows = items.flatMap(({ windows }) => windows);
  const unavailable = snapshots.filter((source) => {
    const view = availability?.[source];
    if (
      view?.complete !== true ||
      !Array.isArray(view.busy) ||
      !view.observedAt ||
      !view.coverage
    )
      return true;
    const observed = instant(view.observedAt);
    const [start, end] = range(view.coverage);
    return (
      observed > at ||
      at - observed > 5 * minute ||
      allWindows.some(([from, to]) => start > Math.max(from, at) || end < to)
    );
  });
  if (unavailable.length)
    return {
      status: "unplaced",
      reason: "availability-unverified",
      sources: unavailable,
    };
  const busy = merge(
    snapshots.flatMap((source) =>
      availability[source].busy.map((span) => {
        const [start, end] = range(span);
        return [
          Math.floor(start / minute) * minute,
          Math.ceil(end / minute) * minute,
        ];
      }),
    ),
  );
  let earliest = Math.ceil(at / minute) * minute;
  let blockedBy;
  const placements = [];
  for (const item of items) {
    const { id, minutes } = item;
    if (blockedBy) {
      placements.push({ id, reason: "prerequisite-unplaced", blockedBy });
      continue;
    }
    const workingRanges = available(item.windows, busy, earliest);
    const free = merge(workingRanges);
    const intervals = allocate(workingRanges, free, item, clock.slot);
    if (intervals.length) {
      earliest = instant(intervals.at(-1).end);
      placements.push({ id, plan: { kind: "intervals", intervals } });
      continue;
    }
    const usable = free.map(([start, end]) => {
      if (item.exact) {
        start = Math.max(start, item.exact[0]);
        end = Math.min(end, item.exact[1]);
      }
      return Math.max(0, (end - start) / minute);
    });
    const availableMinutes = item.minimumMinutes
      ? usable
          .filter((length) => length >= item.minimumMinutes)
          .reduce((a, b) => a + b, 0)
      : Math.max(0, ...usable);
    const reason = item.exact
      ? "exact-unavailable"
      : availableMinutes < minutes
        ? "insufficient-time"
        : "no-editable-placement";
    placements.push({
      id,
      reason,
      minutes,
      availableMinutes,
      shortfallMinutes: Math.max(0, minutes - availableMinutes),
    });
    blockedBy = id;
  }
  return { status: blockedBy ? "unplaced" : "proposed", placements };
}

try {
  process.stdout.write(
    `${JSON.stringify(plan(JSON.parse(readFileSync(0, "utf8"))))}\n`,
  );
} catch (error) {
  process.stdout.write(
    `${JSON.stringify({ status: "unplaced", reason: "invalid-input", message: error.message })}\n`,
  );
  process.exitCode = 2;
}
