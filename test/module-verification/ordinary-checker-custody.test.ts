import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  cp,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { encodeCanonicalJson } from "../../src/controls/canonical-json.js";
import type { MathematicalReview } from "../../src/controls/generated/module-verification-1.js";
import {
  binding,
  valueBinding,
} from "../../src/module-verification/packets.js";

test("binds ordinary checker custody to the run, inspected theorem and accepted hypothesis", async (t) => {
  const root = await mkdtemp(
    join(await realpath(tmpdir()), "checker-custody-"),
  );
  t.after(() => rm(root, { force: true, recursive: true }));
  const compiled = join(root, "dist/src");
  await cp(join(process.cwd(), "dist/src"), compiled, { recursive: true });
  await symlink(
    join(process.cwd(), "node_modules"),
    join(root, "node_modules"),
    "dir",
  );
  await writeFile(join(root, "package.json"), '{"type":"module"}');
  const {
    loadOrdinaryCheckerCustody: load,
  }: typeof import("../../src/module-verification/ordinary-checker-custody.js") =
    await import(
      pathToFileURL(
        join(compiled, "module-verification/ordinary-checker-custody.js"),
      ).href
    );
  const custody = join(root, "module-verification-ordinary-checker-acceptance");
  mkdirSync(join(custody, "files"), { mode: 0o700, recursive: true });
  function store(text: string) {
    const raw = Buffer.from(text);
    const ref = binding(raw);
    writeFileSync(join(custody, "files", ref.byteSha256), raw, { mode: 0o600 });
    return ref;
  }
  const keep = (value: unknown) =>
    store(Buffer.from(encodeCanonicalJson(value)).toString());
  const formalSource = "theorem transfer (h : True) : True := h";
  const source = store(formalSource);
  const exactRetainedRequest = { observations: [] };
  const target = {
    check: "verification-check:transfer",
    claim: store("claim"),
    proof: store("proof"),
    request: keep(exactRetainedRequest),
    response: store("response"),
    context: store("review"),
    release: store("release"),
  };
  const evidence = { kind: "evidence", id: "evidence:premise" } as const;
  const review: MathematicalReview = {
    protocol: "mathematical-review/1",
    check: target.check,
    claim: {
      source: evidence,
      original: source,
      extraction: source,
      extractor: { name: "utf8", version: "1", recipe: "utf8-identity/1" },
      location: { kind: "utf8-bytes", start: 0, length: source.byteLength },
      fragmentSha256: source.byteSha256,
    },
    attempt: {
      reference: { kind: "artifact", id: "artifact:attempt" },
      bytes: source,
    },
    assumptions: [
      { id: "assumption:h", statement: "True", status: "stated", evidence },
    ],
    domains: [{ id: "domain:P", statement: "Prop", evidence }],
    quantifiers: [],
    obligations: [
      {
        id: "obligation:goal",
        statement: "True",
        assumptionIds: ["assumption:h"],
        requiredCases: [],
        dependsOn: [],
        support: [],
      },
    ],
    omittedCases: [],
    verdict: "supported",
    reviewer: {
      actor: "reviewer",
      subject: source,
      invocation: target.context,
      independence: { kind: "attributed", limitations: ["synthetic"] },
    },
    limitations: [],
  };
  const hypothesis = { name: "h", type: "True" };
  const observedTheorem = {
    theorem: "transfer",
    statement: "True → True",
    dependencies: ["transfer"],
    hypotheses: [hypothesis],
    metavariables: false,
    axioms: [],
  };
  const inspectionTranscript = `AOS_INSPECTION:${JSON.stringify(observedTheorem)}`;
  const artifact = store("synthetic compiled artifact"),
    binary = store("fixture lean"),
    helper = store("inspector");
  const library = "/fixture-lean",
    workspace = "/fixture-work";
  const init = "lib/lean/Init.olean",
    lean = "lib/lean/Lean.olean";
  const distribution = keep({
    protocol: "tool-distribution-closure/1",
    root: library,
    entries: ["bin/lean", init, lean].map((path) => ({
      kind: "file",
      path,
      ...(path === "bin/lean" ? binary : store(path)),
    })),
  });
  const imports = [
    { path: `${library}/${init}`, binding: store(init) },
    { path: `${workspace}/Candidate.olean`, binding: artifact },
    { path: `${library}/${lean}`, binding: store(lean) },
  ];
  const version = "Lean (fixture)",
    recipe = "lean4/1",
    axiomPolicy = "lean-standard-no-placeholder/1";
  const authority = keep({
    protocol: "module-verification-ordinary-lean-authority/1",
    version,
    recipe,
    axiomPolicy,
    distribution,
    binary,
    helper,
  });
  const commands = [
    ["version", ["--version"], `${version}\n`],
    ["kernel", ["-o", "Candidate.olean", "Candidate.lean"], ""],
    [
      "imports",
      ["--deps", "Inspect.lean"],
      imports.map((i) => i.path).join("\n"),
    ],
    ["inspect", ["Inspect.lean"], inspectionTranscript],
  ] as const;
  const transcript = keep({
    protocol: "module-verification-ordinary-checker-transcript/1",
    authority,
    workspace,
    imports,
    source,
    artifact,
    helper,
    policy: store("fixture"),
    commands: commands.map(([step, args, out], i) => ({
      step,
      args,
      exitCode: 0,
      processGroup: i + 1,
      processGroupAbsent: true,
      stdout: store(out),
      stderr: store(""),
    })),
  });
  const inspection = store(inspectionTranscript),
    contextId = "separate";
  const statement = keep(observedTheorem.statement);
  const acceptedAssumptions = ["assumption:h"];
  const derivation = {
    accepted: true,
    exactCorrespondence: "The goal follows from h.",
    acceptedAssumptions,
  };
  const prompt = store(
    "Review the claim.\n" +
      JSON.stringify({
        exactRetainedRequest,
        exactBinds: {
          retainedRequest: target.request,
          runClaim: target.claim,
          runProof: target.proof,
          artifact,
        },
        formalSource,
        inspectionTranscript,
        observedTheorem,
        readableTranscription: [],
      }),
  );
  const transport = store(
    [
      { type: "thread.started", thread_id: contextId },
      { type: "turn.started" },
      {
        type: "item.completed",
        item: { type: "agent_message", text: JSON.stringify(derivation) },
      },
      { type: "turn.completed" },
    ]
      .map((event) => JSON.stringify(event))
      .join("\n"),
  );
  const invocation = keep({
    protocol: "module-verification-ordinary-correspondence-invocation/1",
    contextId,
    transportFormat: "codex-exec-jsonl/1",
    toolEvents: 0,
    request: target.request,
    source,
    artifact,
    inspection,
    response: keep(derivation),
    prompt,
    transport,
  });
  function select(theorem: string, type: string) {
    const correspondenceReview = keep({
      protocol: "module-verification-ordinary-correspondence/1",
      accepted: true,
      contextId,
      theorem,
      hypotheses: [{ ...hypothesis, type, assumptionId: "assumption:h" }],
      request: target.request,
      claim: valueBinding(review.claim),
      source,
      artifact,
      inspection,
      statement,
      invocation,
      derivation: keep(derivation),
    });
    const record = {
      kind: "formal-checked",
      check: target.check,
      recipe,
      artifact,
      importManifest: distribution,
      binary,
      version,
      theorem: "transfer",
      extractedStatement: statement,
      dependencyClosure: keep(observedTheorem.dependencies),
      extractedAxioms: keep([]),
      acceptedAssumptions,
      axiomPolicy,
      transcript,
      exitCode: 0,
      correspondenceReview,
    };
    const receipt = keep({
      protocol: "module-verification-ordinary-checker-receipt/1",
      ...target,
      source,
      record,
    });
    const accepted = keep({
      protocol: "accepted-module-verification-ordinary-checks/1",
      entries: [{ claim: target.claim, check: target.check, receipt }],
    });
    writeFileSync(
      join(custody, "anchor.json"),
      encodeCanonicalJson({
        protocol: "module-verification-ordinary-checker-custody/1",
        accepted,
      }),
      { mode: 0o600 },
    );
    const checker = load();
    assert.ok(checker);
    return checker;
  }
  const valid = select("transfer", hypothesis.type);
  assert.equal(valid.checked(target, "review", review), true);
  assert.equal(
    valid.checked({ ...target, check: "unlisted" }, "review", review),
    false,
  );
  assert.throws(
    () => valid.checked({ ...target, proof: target.claim }, "review", review),
    /receipt proof/u,
  );
  assert.throws(
    () => valid.checked(target, contextId, review),
    /separately accepted/u,
  );
  assert.throws(
    () => select("other", "True").checked(target, "review", review),
    /separately accepted/u,
  );
  assert.throws(
    () => select("transfer", "False").checked(target, "review", review),
    /assumption bindings/u,
  );
  assert.throws(() => valid.requireCurrent(), /anchor/u);
  assert.equal(
    select("transfer", hypothesis.type).checked(target, "review", review),
    true,
  );
});
