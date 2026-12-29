import { execFile } from "node:child_process";
import { cpus, totalmem } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

function clock() {
  let idle = 0,
    total = 0;
  for (const cpu of cpus()) {
    idle += cpu.times.idle;
    total += Object.values(cpu.times).reduce((n, t) => n + t, 0);
  }
  return { idle, total };
}
async function cpuLoad() {
  const start = clock();
  await delay(250);
  const end = clock();
  const total = end.total - start.total,
    idle = end.idle - start.idle;
  return total > 0 && idle >= 0 && idle <= total
    ? Math.round((100 * (total - idle)) / total)
    : null;
}
const query = async (file: string, args: string[]) => {
  if (process.platform !== "darwin") return "";
  try {
    const { stdout } = await promisify(execFile)(file, args, {
      timeout: 1500,
      maxBuffer: 256 * 1024,
      env: { LANG: "C", LC_ALL: "C", PATH: "/usr/bin:/usr/sbin:/bin" },
    });
    return stdout;
  } catch {
    return "";
  }
};
export function deviceStats(gpu: string, vm: string, capacity: number) {
  const readings = Array.from(
    gpu.matchAll(/"Device Utilization %"=(\d+)\b/gu),
    (m) => Number(m[1]),
  );
  const value = readings.length === 1 ? readings[0] : undefined;
  const page = Number(vm.match(/page size of (\d+) bytes/u)?.[1]);
  const pages = ["active", "wired down", "occupied by compressor"].map(
    (field) =>
      Number(vm.match(new RegExp(`^Pages ${field}:\\s+(\\d+)`, "mu"))?.[1]),
  );
  const memory = page * pages.reduce((n, v) => n + v, 0);
  return {
    gpu: value !== undefined && value <= 100 ? value : null,
    memory: memory >= 0 && memory <= capacity ? memory : null,
    capacity,
  };
}
export async function resources() {
  const [cpu, gpu, vm] = await Promise.all([
    cpuLoad(),
    query("/usr/sbin/ioreg", ["-r", "-c", "AGXAccelerator", "-d", "1", "-l"]),
    query("/usr/bin/vm_stat", []),
  ]);
  return { cpu, ...deviceStats(gpu, vm, totalmem()) };
}
export type Resources = Awaited<ReturnType<typeof resources>>;
