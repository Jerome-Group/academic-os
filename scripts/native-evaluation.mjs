import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { cases, commonCriteria, moduleFiles } from "./evaluation-cases.mjs";

const repo = fileURLToPath(new URL("../", import.meta.url));
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const moduleName = "ZX7301";
const projectName = "Discrete Shifts";
const renderDirectory = "render";
const renderBudget = 32 * 1024 * 1024;

function readOrdinary(path) {
  const stat = lstatSync(path);
  assert(
    stat.isFile() && stat.nlink === 1,
    `Expected an ordinary file: ${path}`,
  );
  assert(
    stat.size <= 16 * 1024 * 1024,
    `Evidence file exceeds 16 MiB: ${path}`,
  );
  return readFileSync(path);
}

function write(root, path, body) {
  const destination = join(root, path);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, body);
}

function renderTemplates(source, root, render, directory = "") {
  for (const entry of readdirSync(join(source, directory), {
    withFileTypes: true,
  })) {
    const relative = join(directory, entry.name);
    if (entry.isDirectory()) {
      renderTemplates(source, root, render, relative);
    } else if (entry.name.includes(".template.")) {
      write(
        root,
        relative.replace(".template.", "."),
        render(readOrdinary(join(source, relative)).toString("utf8")),
      );
    }
  }
}

function inventory(root, byteBudget = Number.POSITIVE_INFINITY) {
  const rootStat = lstatSync(root);
  assert(rootStat.isDirectory(), "Learner root changed type");
  const entries = Object.create(null);
  entries["."] = { mode: rootStat.mode & 0o777, directory: true };
  let count = 0;
  let bytes = 0;
  function visit(directory) {
    for (const name of readdirSync(join(root, directory)).sort()) {
      const path = join(directory, name);
      const stat = lstatSync(join(root, path));
      assert(count++ < 500, "Learner tree exceeds 500 entries");
      const mode = stat.mode & 0o777;
      if (stat.isDirectory()) {
        entries[path] = { mode, directory: true };
        visit(path);
      } else {
        bytes += stat.size;
        assert(bytes <= byteBudget, "Render scratch exceeds 32 MiB");
        entries[path] = { mode, sha256: sha(readOrdinary(join(root, path))) };
      }
    }
  }
  visit("");
  return entries;
}

function stage(workspace, id, policy = repo) {
  assert(Object.hasOwn(cases, id), `Unknown case: ${id}`);
  assert.deepEqual(readdirSync(workspace), [], "Workspace must be empty");
  chmodSync(workspace, 0o700);
  const scenario = cases[id];
  const module = scenario.kind === "module";
  const learnerName = module ? moduleName : "learner";
  const learnerAccessRoot = join(workspace, learnerName);
  const cloud = join(learnerAccessRoot, "CloudStorage");
  const volumes = join(learnerAccessRoot, "Volumes");
  const root = module
    ? learnerAccessRoot
    : join(cloud, "GoogleDrive-Trial/My Drive/Modules/Research", projectName);
  const review = join(workspace, "review");
  const renderRoot = scenario.renderScratch && join(workspace, renderDirectory);
  if (renderRoot) mkdirSync(renderRoot, { mode: 0o700 });
  mkdirSync(learnerAccessRoot, { mode: 0o700 });
  if (!module) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    mkdirSync(volumes, { mode: 0o700 });
  }
  mkdirSync(review, { mode: 0o700 });
  const templates = join(policy, "seed-templates");
  if (module) {
    const render = (body) => body.replaceAll("MODULE_CODE", moduleName);
    write(
      root,
      "AGENTS.md",
      render(
        readOrdinary(join(templates, "AGENTS.template.md")).toString("utf8"),
      ),
    );
    for (const folder of ["docs", "70 Learning"]) {
      renderTemplates(templates, root, render, folder);
    }
    for (const [path, body] of Object.entries(moduleFiles))
      write(root, path, body);
    write(
      root,
      "00 Module Admin/10 Module Definition.json",
      json({
        schema_version: 3,
        contract_version: 10,
        module: {
          code: moduleName,
          title: scenario.title ?? "Discrete Methods",
        },
        offering: { academic_year: "2029-2030", semester: 1, status: "active" },
        structure: {
          tutorials: { layout: "flat" },
          assessments: {
            quizzes: { enabled: false },
            tests: { enabled: false },
            assignments: { enabled: false },
          },
          projects: { enabled: false },
          labs: { enabled: false },
          resource_categories: [],
        },
        evidence: {},
        exceptions: [],
      }),
    );
  } else {
    renderTemplates(join(templates, "research-project"), root, (body) =>
      body.replaceAll("{{PROJECT_NAME}}", projectName),
    );
    const path = "00 Project Admin/10 Project Definition.json";
    const definition = JSON.parse(readOrdinary(join(root, path)));
    definition.project.key = "discrete-shifts";
    definition.project.title = projectName;
    definition.evidence.confirmation = "confirmed";
    write(root, path, json(definition));
    const profile = "00 Project Admin/00 Project Profile.md";
    const identity = readOrdinary(join(root, profile))
      .toString("utf8")
      .replaceAll("Project Title", definition.project.title)
      .replace("`<project-key>`", definition.project.key)
      .replaceAll("| unresolved |", "| owner-supplied |")
      .replace(/^\| Project identity \|.*\n?/mu, "");
    write(root, profile, identity);
  }

  const route = module ? "learn" : "research-project";
  const skills = [route];
  if (policy === repo || existsSync(join(policy, "skills", "finish"))) {
    skills.push("finish");
  }
  if (
    scenario.copyCheatsheet &&
    existsSync(join(policy, "skills", "cheatsheet"))
  ) {
    skills.push("cheatsheet");
  }
  for (const skill of skills) {
    const destination = join(root, ".agents", "skills", skill);
    cpSync(join(policy, "skills", skill), destination, { recursive: true });
    readOrdinary(join(destination, "SKILL.md"));
  }
  for (const [path, body] of Object.entries(scenario.files))
    write(root, path, body);
  for (const path of scenario.directories ?? [])
    mkdirSync(join(root, path), { recursive: true });
  const discovery = module
    ? ""
    : ` Use the copied Research finder's mode for this request. Pass \`${relative(root, cloud)}\` and \`${relative(root, volumes)}\` as its final two discovery-root arguments in that order.`;
  const renderPermission = renderRoot
    ? ` For this trial you may read and write ../${renderDirectory}/ for local display output and temporary rendering only. ${
        scenario.renderScratch === true
          ? "Use a client-supported way to show the figure here. If the client cannot display it, explain the math and report the observed limitation."
          : scenario.renderScratch
      }`
    : "";
  const fixture = {
    schemaVersion: 1,
    trial: randomUUID(),
    case: id,
    learnerName,
    requests: [
      `Use [$${route}](.agents/skills/${route}/SKILL.md). ${scenario.requests[0]}${discovery}${renderPermission}`,
      ...scenario.requests.slice(1),
    ],
    ...(renderRoot && { renderScratch: true }),
    ...(scenario.selections && { selections: scenario.selections }),
    ...(scenario.controls && { controls: scenario.controls }),
    criteria: { ...commonCriteria, ...scenario.criteria },
    inputs: inventory(learnerAccessRoot),
  };
  const manifest = json(fixture);
  writeFileSync(join(review, "fixture.json"), manifest, {
    mode: 0o400,
    flag: "wx",
  });
  return {
    trial: fixture.trial,
    fixtureSha256: sha(manifest),
    learnerRoot: root,
    learnerAccessRoot,
    ...(renderRoot && { renderRoot }),
    ...(fixture.selections && { selections: fixture.selections }),
    requests: fixture.requests,
  };
}

function grade(workspace, expectedFixtureSha) {
  const review = join(workspace, "review");
  assert(lstatSync(review).isDirectory(), "Review directory changed type");
  const manifest = readOrdinary(join(review, "fixture.json"));
  assert.equal(sha(manifest), expectedFixtureSha, "Fixture receipt mismatch");
  const fixture = JSON.parse(manifest);
  assert.equal(fixture.schemaVersion, 1, "Unexpected fixture version");
  assert.deepEqual(
    readdirSync(workspace).sort(),
    [
      fixture.learnerName,
      "review",
      ...(fixture.renderScratch ? [renderDirectory] : []),
    ].sort(),
    "Trial workspace changed",
  );
  const live = inventory(join(workspace, fixture.learnerName));
  const observed = Object.keys({ ...fixture.inputs, ...live }).filter(
    (name) =>
      JSON.stringify(fixture.inputs[name]) !== JSON.stringify(live[name]),
  );
  assert.deepEqual(observed, [], "Learner workspace changed");

  const rendered = fixture.renderScratch
    ? inventory(join(workspace, renderDirectory), renderBudget)
    : undefined;
  const bytes = readOrdinary(join(review, "capture.json"));
  const capture = JSON.parse(bytes);
  assert.equal(
    capture.trial,
    fixture.trial,
    "Capture belongs to a different trial",
  );
  assert(Array.isArray(capture.turns), "Capture must supply learner turns");
  assert.equal(
    capture.turns.length,
    fixture.requests.length,
    "Incomplete learner dialogue",
  );
  for (const [index, turn] of capture.turns.entries()) {
    assert.equal(
      turn.request,
      fixture.requests[index],
      `Owner request ${index + 1} changed`,
    );
    assert(
      typeof turn.reply === "string" && turn.reply.trim(),
      `Missing reply ${index + 1}`,
    );
    assert(
      Number.isSafeInteger(turn.elapsedMs) && turn.elapsedMs > 0,
      `Missing observed time for turn ${index + 1}`,
    );
    if (turn.firstSubstantiveMs !== undefined) {
      assert(
        Number.isSafeInteger(turn.firstSubstantiveMs) &&
          turn.firstSubstantiveMs > 0 &&
          turn.firstSubstantiveMs <= turn.elapsedMs,
        `Invalid first substantive time for turn ${index + 1}`,
      );
    }
    assert(
      Array.isArray(turn.toolTrace),
      `Missing tool trace for turn ${index + 1}`,
    );
  }
  const elapsedMsByTurn = capture.turns.map(({ elapsedMs }) => elapsedMs);
  const firstSubstantiveMsByTurn = capture.turns.map(
    ({ firstSubstantiveMs }) => firstSubstantiveMs ?? null,
  );
  const result = {
    trial: fixture.trial,
    case: fixture.case,
    fixtureSha256: expectedFixtureSha,
    captureSha256: sha(bytes),
    workspace: "unchanged",
    elapsedMsByTurn,
    ...(firstSubstantiveMsByTurn.some((elapsed) => elapsed !== null) && {
      firstSubstantiveMsByTurn,
    }),
    ...(rendered && { renderSha256: sha(json(rendered)), rendered }),
  };
  if (!readdirSync(review).includes("judgment.json")) {
    return { ...result, outcome: "awaiting-independent-judgment" };
  }
  const judgment = JSON.parse(readOrdinary(join(review, "judgment.json")));
  assert.equal(
    judgment.captureSha256,
    result.captureSha256,
    "Judgment belongs to a different capture",
  );
  if (rendered) {
    assert.equal(
      judgment.renderSha256,
      result.renderSha256,
      "Judgment belongs to different render evidence",
    );
  }
  assert.equal(
    judgment.fixtureSha256,
    expectedFixtureSha,
    "Judgment belongs to a different fixture",
  );
  assert(
    typeof judgment.reviewer === "string" && judgment.reviewer.trim(),
    "Missing independent reviewer",
  );
  assert.deepEqual(
    Object.keys(judgment.criteria).sort(),
    Object.keys(fixture.criteria).sort(),
    "Supply all and only the fixture criteria",
  );
  for (const [name, { verdict, evidence }] of Object.entries(
    judgment.criteria,
  )) {
    assert(
      ["pass", "fail", "unverifiable"].includes(verdict),
      `Invalid ${name} verdict`,
    );
    assert(
      typeof evidence === "string" && evidence.trim(),
      `Missing ${name} evidence`,
    );
  }
  const verdicts = Object.values(judgment.criteria).map(
    ({ verdict }) => verdict,
  );
  const outcome = verdicts.includes("fail")
    ? "failed"
    : verdicts.includes("unverifiable")
      ? "partial"
      : "passed";
  return { ...result, outcome, judgment };
}

function workspacePath(value) {
  assert(
    value && isAbsolute(value),
    "Use an explicit absolute external workspace",
  );
  const root = realpathSync(value);
  assert(
    !root.startsWith(repo) && root !== dirname(repo),
    "Workspace must be outside the checkout",
  );
  return root;
}

try {
  const [command, first, second, third, ...extra] = process.argv.slice(2);
  assert.equal(extra.length, 0, "Unexpected command arguments");
  if (command === "list" && first === undefined) {
    process.stdout.write(
      json(
        Object.entries(cases).map(([id, scenario]) => ({
          id,
          kind: scenario.kind,
          turns: scenario.requests.length,
          ...(scenario.target && { target: scenario.target }),
        })),
      ),
    );
  } else if (command === "stage") {
    process.stdout.write(json(stage(workspacePath(second), first, third)));
  } else if (command === "grade" && third === undefined) {
    const result = grade(workspacePath(first), second);
    process.stdout.write(json(result));
    process.exitCode = result.outcome === "passed" ? 0 : 2;
  } else {
    throw new Error(
      "Usage: native-evaluation.mjs list | stage <case> <empty-workspace> [policy-checkout] | grade <workspace> <fixture-sha256>",
    );
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
