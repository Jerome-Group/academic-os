/* global ObjC, $ -- macOS JavaScript for Automation bridge */

import { isMap, isSeq, parseDocument } from "yaml";
import {
  numberedRecordId,
  recordNumberKey,
} from "../contract/numbered-record-identity.js";
import { isDoDate } from "../tasks/do-date.js";
import {
  attributeRequest,
  latin1,
  observeDirectory,
  sha256,
} from "./macos.mjs";

ObjC.bindFunction("getattrlistbulk", [
  "int",
  ["int", "void *", "void *", "unsigned long", "unsigned long"],
]);

ObjC.bindFunction("fpathconf", ["long", ["int", "int"]]);

const caseSensitiveNames = 11; // _PC_CASE_SENSITIVE

export function tutorialFileKey(moduleFd) {
  const caseSensitive = Number($.fpathconf(moduleFd, caseSensitiveNames)) === 1;
  return (path) => {
    const key = path
      .split("/")
      .filter((part) => part && part !== ".")
      .join("/")
      .normalize("NFC");
    return caseSensitive ? key : key.toLowerCase();
  };
}

const directoryBytes = 4096;
const maximumEntries = 64;
const maximumPaths = 8;
const recordPrefixBytes = 2048;
const replicaReadBytes = 64 * 1024;
const maximumReplicaReads = 8;
const nameAttributes = 0x80000001; // ATTR_CMN_RETURNED_ATTRS | ATTR_CMN_NAME
const nameRequest = attributeRequest(0, nameAttributes);

function numberedEntries(fd) {
  const data = $.NSMutableData.dataWithLength(directoryBytes);
  const records = [];
  let observed = 0;
  for (;;) {
    const count = $.getattrlistbulk(
      fd,
      nameRequest.bytes,
      data.mutableBytes,
      directoryBytes,
      0,
    );
    if (count < 0 || observed + count > maximumEntries) return undefined;
    if (count === 0) return records;
    observed += count;
    const entries = new DataView(
      Uint8Array.from(latin1(data), (byte) => byte.charCodeAt(0)).buffer,
    );
    let offset = 0;
    for (let index = 0; index < count; index++) {
      // Packed length and attribute_set_t precede attrreference_t.
      if (
        offset + 32 > directoryBytes ||
        entries.getUint32(offset + 4, true) !== nameAttributes
      )
        return undefined;
      const end = offset + entries.getUint32(offset, true);
      const start = offset + 24 + entries.getInt32(offset + 24, true);
      const length = entries.getUint32(offset + 28, true);
      if (
        end > directoryBytes ||
        start < offset + 32 ||
        length < 2 ||
        start + length > end
      )
        return undefined;
      const name = ObjC.unwrap(
        $.NSString.alloc.initWithDataEncoding(
          data.subdataWithRange($.NSMakeRange(start, length - 1)),
          $.NSUTF8StringEncoding,
        ),
      );
      if (typeof name !== "string" || /[/\0\r\n]/u.test(name)) return undefined;
      const number = numberedRecordId(name);
      if (number !== undefined)
        records.push({ name, number: recordNumberKey(number) });
      offset = end;
    }
  }
}

function recordMetadata(prefix, decoder) {
  const bytes = latin1(prefix.buffer.data);
  if (!/^(?:\u00ef\u00bb\u00bf)?---\r?\n/u.test(bytes)) return undefined;
  const header = /^(.*\r?\n)([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(bytes);
  if (!header || (!prefix.complete && !header[0].endsWith("\n")))
    throw new Error("Incomplete prior record metadata.");
  const start = header[1].length;
  const metadata = parseDocument(
    decoder.decode(prefix.buffer.subarray(start, start + header[2].length)),
  );
  if (
    !isMap(metadata.contents) ||
    metadata.errors.length ||
    metadata.warnings.length
  )
    throw new Error("Invalid prior record metadata.");
  return metadata;
}

function replacementNumbers(metadata) {
  const replacement = metadata.get("supersedes", true);
  const ids = isSeq(replacement)
    ? replacement.items.map((item) => item?.value)
    : [replacement?.value];
  return ids.every((id) =>
    typeof id === "string"
      ? /^\d+$/u.test(id)
      : Number.isSafeInteger(id) && id >= 0,
  )
    ? ids.map((id) => recordNumberKey(String(id)))
    : [];
}

function compareNumbers(a, b) {
  return a.length - b.length || compareText(a, b);
}

function compareText(a, b) {
  return a < b ? -1 : Number(a > b);
}

function distinctRecords(records, digest) {
  const distinct = [];
  let incomplete = false;
  for (const record of records.sort(
    (a, b) => a.name.length - b.name.length || compareText(a.name, b.name),
  )) {
    const { prefix } = record;
    if (
      !distinct.some((peer) => {
        if (
          peer.prefix.complete !== prefix.complete ||
          !peer.prefix.buffer.equals(prefix.buffer)
        )
          return false;
        if (prefix.complete) return true;
        const exact = digest(record);
        const other = exact === undefined ? undefined : digest(peer);
        if (other === undefined) incomplete = true;
        return exact !== undefined && exact === other;
      })
    )
      distinct.push(record);
  }
  return { distinct, incomplete };
}

function legacyTutorialTargets(map, { kind, name }, fileKey) {
  const targets = new Map();
  if (kind !== "tutorial") return targets;
  const blocks = map.units.flatMap(({ source }) => source.tutorials);
  const other = new Set(
    map.exerciseSets.flatMap(({ sources }) =>
      sources.map(({ file }) => fileKey(file)),
    ),
  );
  const selected = [];
  for (const block of blocks) {
    if (typeof block === "string") other.add(fileKey(block));
    else if (block.block === name) selected.push(...block.sources);
    else for (const { file } of block.sources) other.add(fileKey(file));
  }
  const files = new Set(selected.map(({ file }) => file));
  for (const { file, role } of selected) {
    if (
      /\.pdf$/iu.test(file) &&
      (role === "questions" || (files.size === 1 && role === "notes"))
    )
      targets.set(file, !other.has(fileKey(file)));
  }
  return targets;
}

function scopedPrior(fd, read, selected, map, lecture, decoder, fileKey) {
  const entries = numberedEntries(fd);
  if (!entries) return undefined;
  const selectedUnits = selected.units.map(({ unit }) => unit);
  const legacy = legacyTutorialTargets(map, selected.selection, fileKey);
  const legacyKeys = fileKey && new Set(Array.from(legacy.keys(), fileKey));
  const byNumber = new Map();
  let fallback = false;
  for (const entry of entries) {
    const group = byNumber.get(entry.number) ?? { matches: [], unknown: false };
    byNumber.set(entry.number, group);
    const prefix = read(entry.name, recordPrefixBytes);
    if (!prefix) return undefined;
    const metadata = recordMetadata(prefix, decoder);
    const unit = metadata?.get("unit");
    const target = metadata?.has("target")
      ? metadata.get("target")
      : lecture
        ? unit
        : undefined;
    if (target !== selected.selection.name && legacy.get(target) !== true) {
      const ambiguous =
        typeof target === "string" && legacyKeys?.has(fileKey(target));
      if (ambiguous) fallback = true;
      if (typeof target !== "string" || ambiguous) group.unknown = true;
      continue;
    }
    const date = metadata.get("date");
    const units = metadata.get("units", true);
    const declared =
      units === undefined
        ? [unit]
        : isSeq(units)
          ? units.items.map((item) => item?.value)
          : [];
    const mode = metadata.get("mode");
    if (
      !isDoDate(date) ||
      !declared.length ||
      !declared.every((name) => typeof name === "string" && name.trim()) ||
      (unit !== undefined && !declared.includes(unit)) ||
      (mode !== undefined && (typeof mode !== "string" || !mode.trim()))
    ) {
      group.unknown = true;
      fallback = true;
      continue;
    }
    if (!declared.every((name) => selectedUnits.includes(name))) continue;
    group.matches.push({
      ...entry,
      prefix,
      date,
      mode,
      target,
      units: JSON.stringify([...new Set(declared)].sort()),
      sources: JSON.stringify(metadata.get("sources", true)),
      replaces: replacementNumbers(metadata),
    });
  }

  let replicaReads = 0;
  const digests = new Map();
  const digest = ({ name, prefix }) => {
    if (digests.has(name)) return digests.get(name);
    if (replicaReads >= maximumReplicaReads) return undefined;
    replicaReads++;
    const full = read(name, replicaReadBytes);
    const exact =
      full?.complete &&
      full.buffer.byteLength >= prefix.buffer.byteLength &&
      full.buffer.subarray(0, prefix.buffer.byteLength).equals(prefix.buffer)
        ? sha256(full.buffer)
        : undefined;
    digests.set(name, exact);
    return exact;
  };
  for (const group of byNumber.values()) {
    const { distinct, incomplete } = distinctRecords(group.matches, digest);
    group.matches = distinct;
    fallback ||= incomplete;
  }
  const candidates = [...byNumber.values()].flatMap(({ matches }) => matches);
  const superseded = new Set();
  const changedScope = new Set();
  for (const record of candidates) {
    const source = byNumber.get(record.number);
    const compatible = ({ units, mode, target }) =>
      (legacy.size <= 1 || target === record.target) &&
      units === record.units &&
      (mode === record.mode || mode === undefined || record.mode === undefined);
    for (const number of record.replaces) {
      if (compareNumbers(number, record.number) >= 0) continue;
      const group = byNumber.get(number);
      const predecessors = group?.matches.filter(compatible) ?? [];
      if (group?.unknown) {
        fallback = true;
        continue;
      }
      if (!predecessors.length) continue;
      if (
        source.unknown ||
        source.matches.filter(compatible).length !== 1 ||
        predecessors.length !== 1 ||
        predecessors[0].mode !== record.mode
      ) {
        fallback = true;
        continue;
      }
      const [previous] = predecessors;
      superseded.add(previous);
      if (previous.sources !== record.sources) changedScope.add(previous.name);
    }
  }
  const current = candidates.filter((record) => !superseded.has(record));
  if (current.length + changedScope.size > maximumPaths) return undefined;
  return {
    fallback,
    changedScope: [...changedScope].sort(),
    matches: current.sort(
      (a, b) =>
        compareText(b.date, a.date) ||
        compareNumbers(b.number, a.number) ||
        compareText(a.name, b.name),
    ),
  };
}

export function readPriorWork(moduleFd, selected, map, decoder, fileKey) {
  const lecture = selected.selection.kind === "unit";
  const directory = `70 Learning/${lecture ? "10 Lectures" : "20 Tutorials"}/records`;
  try {
    const result = observeDirectory(moduleFd, directory, (fd, read) =>
      scopedPrior(fd, read, selected, map, lecture, decoder, fileKey),
    );
    if (result) {
      const { matches, fallback, changedScope } = result;
      if (!matches.length) return fallback ? { status: "fallback" } : undefined;
      const location = (name) => `${directory}/${name}`;
      return {
        ...(matches.length === 1 && !fallback
          ? { path: location(matches[0].name) }
          : { paths: matches.map(({ name }) => location(name)) }),
        ...(changedScope.length && {
          replacedPaths: changedScope.map(location),
        }),
        ...(fallback && { status: "fallback" }),
      };
    }
  } catch {}
  return { status: "fallback" };
}
