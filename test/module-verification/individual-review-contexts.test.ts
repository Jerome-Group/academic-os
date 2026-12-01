import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { encodeCanonicalJson } from "../../src/controls/canonical-json.js";
import type {
  Check,
  IndividualReviewAcceptance,
  Observation,
  ReviewPacket,
  RunProof,
} from "../../src/controls/generated/module-verification-1.js";
import {
  binding,
  bytes,
  jsonFile,
  logicalFile,
} from "../../src/module-verification/packets.js";
import {
  provisionalReview,
  syntheticQuestion,
} from "../controls/module-verification-fixtures.js";

const node24 = process.versions.node.startsWith("24.")
  ? process.execPath
  : process.env.ACADEMIC_OS_VERIFICATION_NODE24;

test("built retained-run inspection reads exact fixed individual review contexts", {
  skip:
    node24 === undefined ? "A verified Node 24 executable is required." : false,
}, async () => {
  assert.ok(node24);
  const scratch = await mkdtemp(
    join(await realpath(tmpdir()), "individual-review-"),
  );
  try {
    const installed = join(scratch, "installation");
    const compiled = join(installed, "dist/src");
    const module = join(compiled, "module-verification");
    await cp(join(process.cwd(), "dist/src"), compiled, { recursive: true });
    await writeFile(join(installed, "package.json"), '{"type":"module"}');
    await symlink(
      join(process.cwd(), "node_modules"),
      join(installed, "node_modules"),
      "dir",
    );

    const parent = join(scratch, "runs");
    await mkdir(parent, { mode: 0o700 });
    const directory = await stat(parent, { bigint: true });
    const runRetention = join(module, "run-retention");
    await mkdir(runRetention, { mode: 0o700 });
    const ordinary = { mode: 0o600 };
    await writeFile(
      join(runRetention, "anchor.json"),
      encodeCanonicalJson({
        protocol: "module-verification-run-owner/1",
        scope: "isolated-synthetic",
        parent,
        device: String(directory.dev),
        inode: String(directory.ino),
        exclusionRoots: [],
      }),
      ordinary,
    );
    const built: typeof import("../../src/module-verification/run-evidence.js") =
      await import(pathToFileURL(join(module, "run-evidence.js")).href);
    const owner = await built.VerificationRunOwner.loadFixed();
    const runtime = binding(
      await readFile(join(module, "release/package.json")),
    );

    const review = provisionalReview();
    const check: Check = {
      kind: "assessment",
      id: "verification-check:assessment",
      submission: review.submission.reference,
      question: review.question.reference,
      applicabilityDecisions: [],
      allocationRequirement: "truthful-review",
    };
    const source = logicalFile("observations/question.md", syntheticQuestion);
    const observation: Observation = {
      reference: check.question,
      role: "question",
      file: source,
      origin: { kind: "direct", binding: binding(bytes(source.content)) },
    };
    const inputFile = jsonFile("input.json", { scope: "structural fixture" });
    const kit = binding(Buffer.from("synthetic kit"));
    const input = binding(bytes(inputFile.content));
    const requestFile = jsonFile(
      "requests/" + Buffer.from(check.id).toString("base64url") + ".json",
      {
        protocol: "module-verification-review-request/1",
        inputManifest: input,
        check,
        observations: [
          observation,
          {
            ...observation,
            reference: check.submission,
            role: "attempt",
            file: logicalFile("observations/submission.md", syntheticQuestion),
          },
        ],
      },
    );
    const makeRun = async () => {
      const before = new Set(await readdir(parent));
      const run = await owner.begin({ kit, input, release: runtime });
      const request = binding(bytes(requestFile.content));
      const results: RunProof["results"] = [
        {
          kind: "unmet",
          prerequisite: { kind: "missing-review", check: check.id, request },
        },
      ];
      const teardown = jsonFile("teardown.json", {
        protocol: "module-verification-run-teardown/1",
        claim: run.claim,
        scratchAllocated: false,
        spawnedChildren: 0,
      });
      const evidence: RunProof["evidenceFiles"] = [
        inputFile,
        requestFile,
        jsonFile("results.json", results),
        teardown,
      ];
      for (const file of evidence) await run.retain(file);
      const readback = jsonFile("readback.json", await run.readBack());
      evidence.push(readback);
      await run.retain(readback);
      const proof: RunProof = {
        protocol: "module-verification-run/1",
        kit,
        inputManifest: input,
        runtimeRelease: runtime,
        scope: "supplied-bytes",
        reviews: [],
        results,
        evidenceFiles: evidence,
        cleanup: {
          kind: "retained",
          claim: run.claim,
          teardown: binding(bytes(teardown.content)),
          evidenceReadback: binding(bytes(readback.content)),
        },
      };
      const proofBinding = await run.retain(jsonFile("proof.json", proof));
      const [name, ...other] = (await readdir(parent)).filter(
        (item) => !before.has(item),
      );
      assert.ok(name);
      assert.deepEqual(other, []);
      return {
        directory: join(parent, name),
        claim: run.claim,
        proof: proofBinding,
        request,
      };
    };
    const first = await makeRun();
    const second = await makeRun();
    const inspect = (
      run: typeof first,
      expected: string,
      extra: string[] = [],
    ) => {
      const result = spawnSync(
        node24,
        [
          join(module, "retained-run-command.js"),
          "--run-directory",
          run.directory,
          "--claim",
          run.claim.byteSha256,
          "--proof",
          run.proof.byteSha256,
          "--review-contexts",
          ...extra,
        ],
        { encoding: "utf8", timeout: 15_000, cwd: installed },
      );
      assert.ifError(result.error);
      assert.equal(
        result.status,
        expected === "review-contexts-verified" ? 0 : 2,
        result.stderr + result.stdout,
      );
      const report = JSON.parse(result.stdout);
      assert.equal(report.kind, expected, result.stdout);
      return report;
    };
    inspect(first, "review-contexts-unmet");
    inspect(first, "refused", ["--acceptance", "untrusted.json"]);

    const custody = join(
      installed,
      "module-verification-individual-review-acceptance",
    );
    const files = join(custody, "files");
    const anchor = join(custody, "anchor.json");
    await mkdir(custody, { mode: 0o700 });
    await mkdir(files, { mode: 0o700 });
    const retain = async (value: unknown) => {
      const raw = encodeCanonicalJson(value);
      const seal = binding(raw);
      await writeFile(join(files, seal.byteSha256), raw, ordinary);
      return seal;
    };
    const response: ReviewPacket = {
      kind: "assessment",
      check: check.id,
      review,
    };
    const makeEntry = async (
      run: typeof first,
      options: {
        path?: string;
        proof?: typeof first.proof;
        accepted?: boolean;
        wrongSource?: boolean;
        impossibleEstimate?: boolean;
      } = {},
    ) => {
      const contextId = "structural-context";
      const request = await retain(
        JSON.parse(Buffer.from(bytes(requestFile.content)).toString("utf8")),
      );
      const output = structuredClone(response);
      if (options.impossibleEstimate) {
        const criterion = output.review.criteria[0];
        assert.equal(criterion.applicability, "applies");
        assert.equal(criterion.basis.kind, "inferred");
        criterion.allocation = {
          kind: "numeric",
          unit: "points",
          maximum: "2",
          estimate: { kind: "known", value: "3" },
          allocationSource: criterion.basis.sources[0],
        };
      }
      if (options.wrongSource)
        output.review.question.bytes = binding(Buffer.from("wrong source"));
      const result = await retain(output);
      const actualToolReads = await retain({
        protocol: "module-verification-individual-review-tool-reads/1",
        contextId,
        request,
        reads: [
          {
            path: options.path ?? source.path,
            binding: binding(bytes(source.content)),
          },
        ],
      });
      const separateDerivation = await retain({
        protocol: "module-verification-individual-review-derivation/1",
        contextId,
        request,
        reasoning: "Synthetic structural fixture exercises exact linkage.",
      });
      const related = {
        contextId,
        runClaim: run.claim,
        runProof: options.proof ?? run.proof,
        request,
        response: result,
        actualToolReads,
        separateDerivation,
      };
      const contextManifest = await retain({
        protocol: "module-verification-individual-review-context/1",
        ...related,
      });
      const acceptedJudgment = await retain({
        protocol: "module-verification-individual-review-judgment/1",
        ...related,
        contextManifest,
        contextSeparationAccepted: true,
        separateDerivationAccepted: options.accepted ?? true,
      });
      return {
        request,
        response: result,
        contextManifest,
        actualToolReads,
        separateDerivation,
        acceptedJudgment,
      };
    };
    const install = async (reviews: IndividualReviewAcceptance["reviews"]) => {
      const accepted = await retain({
        protocol: "accepted-individual-review-contexts/1",
        reviews,
        limitations: [
          "Structural fixture with no actual review or assessment.",
        ],
      } satisfies IndividualReviewAcceptance);
      await writeFile(
        anchor,
        encodeCanonicalJson({
          protocol: "module-verification-individual-review-custody/1",
          accepted,
        }),
        ordinary,
      );
      return accepted;
    };
    await install([await makeEntry(first, { impossibleEstimate: true })]);
    const invalidEstimate = inspect(first, "refused");
    assert.match(
      JSON.stringify(invalidEstimate.refusal),
      /estimated points exceed/u,
    );

    const original = await makeEntry(first);
    const accepted = await install([original]);
    const before = await readFile(anchor);
    const report = inspect(first, "review-contexts-verified");
    assert.deepEqual(report, {
      kind: "review-contexts-verified",
      claim: first.claim,
      proof: first.proof,
      accepted,
      verified: [
        {
          check: check.id,
          request: first.request,
          response: original.response,
          contextManifest: original.contextManifest,
        },
      ],
      missing: [],
    });
    inspect(second, "review-contexts-unmet");
    assert.deepEqual(await readFile(anchor), before);

    await install([await makeEntry(first, { proof: second.proof })]);
    inspect(first, "review-contexts-unmet");
    await install([original, await makeEntry(second)]);
    assert.match(
      JSON.stringify(inspect(first, "refused")),
      /Duplicate individual review request or context identity/u,
    );
    await install([await makeEntry(first, { path: "unrelated.md" })]);
    assert.match(
      JSON.stringify(inspect(first, "refused")),
      /no exact request source/u,
    );
    await install([await makeEntry(first, { wrongSource: true })]);
    assert.match(
      JSON.stringify(inspect(first, "refused")),
      /individual review source bytes/u,
    );
    await install([await makeEntry(first, { accepted: false })]);
    assert.match(
      JSON.stringify(inspect(first, "refused")),
      /individual review acceptance judgment/u,
    );
    await install([original]);
    assert.deepEqual(inspect(first, "review-contexts-verified"), report);
  } finally {
    await rm(scratch, { recursive: true });
  }
});
