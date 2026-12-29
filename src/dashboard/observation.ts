import { lstat, realpath } from "node:fs/promises";
import { z } from "zod";
import { decode, envelope } from "../imports/records.js";
import { readNoFollow } from "../mounted/read-safe-file.js";

export const count = z.int().nonnegative();
export const stamp = envelope.startedAt;
export const hour = 3600000;
export const level = {
  current: "good",
  processed: "good",
  complete: "good",
  ready: "good",
  empty: "waiting",
  locked: "waiting",
  pending: "waiting",
  disabled: "off",
  login: "action",
  refused: "action",
  failed: "action",
  review: "action",
  overdue: "action",
  unknown: "action",
} as const;
export type State = keyof typeof level;
export function observation(
  state: State,
  observedAt: string | null,
  lastSuccess: string | null,
  detail: string,
) {
  return { state, level: level[state], observedAt, lastSuccess, detail };
}
export type Observation = ReturnType<typeof observation>;
export function unknown(next: string) {
  return observation("unknown", null, null, next);
}
export async function readLocal(path: string, limit = 1024 * 1024) {
  const info = await lstat(path);
  if (!info.isFile() || info.nlink !== 1 || (await realpath(path)) !== path)
    throw new Error("Invalid receipt path.");
  return readNoFollow(path, limit);
}
export async function owned(path: string, executable = false) {
  const info = await lstat(path);
  if (
    info.uid !== process.getuid?.() ||
    info.mode & (executable ? 0o022 : 0o077) ||
    (executable && !(info.mode & 0o100))
  )
    throw new Error("Check local file ownership.");
  return readLocal(path);
}
export async function receipt<T>(
  path: string,
  schema: z.ZodType<T>,
  limit?: number,
) {
  return decode(await readLocal(path, limit), schema, "status");
}
export async function optional<T>(read: () => Promise<T>) {
  try {
    return await read();
  } catch {
    return null;
  }
}
export function exact(left: string[], right: string[]) {
  const a = new Set(left);
  return (
    a.size === left.length &&
    left.length === right.length &&
    new Set(right).size === right.length &&
    right.every((v) => a.has(v))
  );
}
export function showWhen(now: Date, attempt: string, success: string | null) {
  if (attempt > now.toISOString() || (success && success > attempt))
    throw new Error("Invalid receipt time.");
}
