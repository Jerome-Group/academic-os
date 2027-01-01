import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { importPlan } from "../imports/targets.js";
import { delivered } from "./delivery.js";
import { optional } from "./observation.js";
import { authorized, blocked, type Selection, type Site } from "./selection.js";

const login = Symbol("NTULearn login");
type Ticket = {
  origin: string;
  approval: string;
  target: string | null | typeof login;
  until: number;
};
type Outcome = Awaited<ReturnType<typeof delivered>>;
type Step = {
  name: string;
  role: string;
  ms?: number;
  detail:
    | Outcome
    | {
        status:
          | "Queued"
          | "Running"
          | "Busy"
          | "Held"
          | "Check receipt"
          | "Check route";
      };
};
type Batch = { started: string; steps: Step[]; active: boolean };
type Choice = { name: string; roles: string[]; ticket: string };
export type RunView = {
  access?: { at: string; login: boolean };
  hold: string | null;
  choices: Choice[];
  all: string | null;
  last: Batch | null;
  signIn?: { ticket: string; message: string };
};

async function pull(
  path: string,
  plan: Selection,
  site: Site,
): Promise<Step["detail"]> {
  const selection = await importPlan(plan.config, true, site.key);
  const [route] = selection.routes;
  if (
    !route ||
    selection.routes.length !== 1 ||
    route.course.siteId !== site.siteId ||
    route.target !== site.destination ||
    !route.active
  )
    return { status: "Check route" };
  await route.confirm();
  if ((await authorized(path)).approval !== plan.approval)
    return { status: "Held" };
  const start = new Date().toISOString();
  let output: string,
    code = 0;
  try {
    ({ stdout: output } = await promisify(execFile)(
      plan.launcher,
      ["pull", site.key],
      { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    ));
  } catch (error) {
    if (!(error instanceof Error && "code" in error)) throw error;
    if (error.code === 75) return { status: "Busy" };
    if (
      error.code !== 1 ||
      !("stdout" in error) ||
      typeof error.stdout !== "string"
    )
      throw error;
    code = 1;
    output = error.stdout;
  }
  return delivered(plan, route, output, code, start, new Date().toISOString());
}

async function openLogin() {
  const command = fileURLToPath(
    new URL("../../../scripts/ntulearn-login.command", import.meta.url),
  );
  await promisify(execFile)("/usr/bin/open", ["-a", "Terminal", command], {
    timeout: 10000,
  });
}
export function manualRuns(
  path: string,
  now = () => new Date(),
  launch = openLogin,
) {
  let access: RunView["access"];
  let openedAt = 0;
  let failed = false;
  const cooling = () => openedAt > 0 && now().getTime() - openedAt < 60000;
  let last: Batch | null = null,
    starting = false;
  const tickets = new Map<string, Ticket>();
  function issue(
    origin: string,
    plan: Selection,
    target: string | null | typeof login,
  ) {
    const id = randomBytes(24).toString("base64url");
    tickets.set(id, {
      origin,
      approval: plan.approval,
      target,
      until: now().getTime() + 600000,
    });
    while (tickets.size > 256)
      tickets.delete(tickets.keys().next().value ?? "");
    return id;
  }
  async function view(origin: string): Promise<RunView> {
    const plan = await optional(() => authorized(path));
    if (!plan)
      return {
        hold: "Manual runs disabled",
        choices: [],
        all: null,
        last: null,
      };
    const hold = await blocked(path, now());
    const disabled = starting || last?.active || hold;
    const choices = plan.targets.map((target) => ({
      name: target.split("/").at(-1) ?? target,
      roles: plan.sites.filter((s) => s.target === target).map((s) => s.role),
      ticket: disabled ? "" : issue(origin, plan, target),
    }));
    return {
      hold,
      ...(access ? { access } : {}),
      choices,
      ...(origin.startsWith("https://")
        ? {
            signIn: {
              ticket: disabled || cooling() ? "" : issue(origin, plan, login),
              message: failed
                ? "Could not open Terminal on the Mini. Run ntulearn login there."
                : cooling()
                  ? "Sign-in requested. Open Jump Desktop and check Chrome on the Mini."
                  : "Open the NTU login window on the Mini, then connect with Jump Desktop.",
            },
          }
        : {}),
      all: disabled ? null : issue(origin, plan, null),
      last,
    };
  }
  async function work(batch: Batch, approval: string, sites: Site[]) {
    try {
      for (const [i, site] of sites.entries()) {
        const step = batch.steps[i];
        if (!step) break;
        const plan = await optional(() => authorized(path));
        if (!plan || plan.approval !== approval || (await blocked(path, now())))
          break;
        step.detail = { status: "Running" };
        const start = performance.now();
        step.detail = (await optional(() => pull(path, plan, site))) ?? {
          status: "Check receipt",
        };
        if (["Sign in", "Verified", "Empty"].includes(step.detail.status))
          access = {
            at: now().toISOString(),
            login: step.detail.status === "Sign in",
          };
        step.ms = Math.round(performance.now() - start);
        if (["Sign in", "Busy", "Held"].includes(step.detail.status)) break;
      }
    } finally {
      for (const step of batch.steps)
        if (["Queued", "Running"].includes(step.detail.status))
          step.detail = { status: "Held" };
      batch.active = false;
    }
  }
  async function start(origin: string, id: string) {
    if (starting || last?.active) return 409;
    const ticket = tickets.get(id);
    if (!ticket || origin !== ticket.origin || ticket.until <= now().getTime())
      return 403;
    tickets.clear();
    starting = true;
    try {
      const plan = await optional(() => authorized(path));
      if (
        !plan ||
        plan.approval !== ticket.approval ||
        (await blocked(path, now()))
      )
        return 409;
      if (ticket.target === login) {
        if (!origin.startsWith("https://") || cooling()) return 409;
        try {
          await launch();
          openedAt = now().getTime();
          failed = false;
        } catch {
          failed = true;
        }
        return 303;
      }
      const sites = plan.sites.filter(
        (s) => ticket.target === null || s.target === ticket.target,
      );
      if (!sites.length) return 409;
      last = {
        started: now().toISOString(),
        active: true,
        steps: sites.map(({ name, role }) => ({
          name,
          role,
          detail: { status: "Queued" },
        })),
      };
      void work(last, plan.approval, sites).catch(() => undefined);
      return 303;
    } finally {
      starting = false;
    }
  }
  return { view, start, access: () => access };
}
