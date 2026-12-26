import assert from "node:assert/strict";
import { lstat, mkdtemp, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { runBoundedProcess } from "../bounded-process.js";
import { requireCheatsheetExecutable } from "../cheatsheet/toolchain.js";
import { sha256Bytes } from "../checksum.js";

export const journeyReceiptLabel = "Synthetic cheatsheet journey evidence: ";
export const journeyFailureLabel = "Synthetic cheatsheet journey failed: ";
export const journeyReceiptName = "journey.json";

const rootPrefix = "synthetic-journey-startup-";

export async function createJourneyEvidenceRoot(): Promise<string> {
  return mkdtemp(join(await realpath(tmpdir()), rootPrefix));
}

export async function requireJourneyEvidenceRoot(root: string): Promise<void> {
  assert.ok(
    isAbsolute(root) &&
      dirname(root) === (await realpath(tmpdir())) &&
      basename(root).startsWith(rootPrefix) &&
      (await realpath(root)) === root,
    "Expected this invocation’s owned journey root.",
  );
}

export async function verifyJourneyReceipt(root: string): Promise<void> {
  await requireJourneyEvidenceRoot(root);
  const receipt = JSON.parse(
    (await readArtifact(join(root, journeyReceiptName), 256 * 1024)).toString(
      "utf8",
    ),
  );
  assert.equal(receipt.status, "passed");
  const workspace = receipt.workspace;
  assert.ok(
    typeof workspace === "string" &&
      dirname(workspace) === root &&
      basename(workspace).startsWith("academic-os-synthetic-midterm-") &&
      (await realpath(workspace)) === workspace,
    "The journey workspace must belong to this invocation.",
  );
  const preview = join(workspace, "preview.png");
  assert.equal(receipt.preview, preview);
  const png = await readArtifact(preview);
  assert.ok(
    png.subarray(0, 16).toString("hex") ===
      "89504e470d0a1a0a0000000d49484452" &&
      png.subarray(-12).toString("hex") === "0000000049454e44ae426082",
    "Invalid PNG preview framing.",
  );
  assert.equal(
    sha256Bytes(png),
    receipt.previewSha256,
    "Unexpected PNG preview digest.",
  );

  const personal = join(
    workspace,
    "Modules/Y2S1/MH2100/10 Learning Materials/30 Personal Notes",
  );
  for (const [mode, evidence] of [
    ["open-book", receipt.layoutProfiles.openBook],
    ["dense", receipt.layoutProfiles.dense],
  ]) {
    const path = join(personal, `Synthetic ${mode} layout.pdf`);
    const pdf = await readArtifact(path);
    assert.equal(
      sha256Bytes(pdf),
      evidence.pdfSha256,
      `Unexpected digest for the ${mode} PDF.`,
    );
    assert.ok(
      Number.isInteger(evidence.pages) && evidence.pages > 0,
      `Invalid page count in journey receipt for ${mode}.`,
    );

    let output = "";
    const result = await runBoundedProcess({
      executable: requireCheatsheetExecutable("pdfinfo"),
      args: [path],
      cwd: workspace,
      env: { ...process.env, LC_ALL: "C" },
      timeoutMs: 10_000,
      onOutput: (chunk, channel) => {
        if (channel === "stdout") output += chunk.toString();
        assert.ok(output.length <= 64 * 1024, "Oversized pdfinfo output.");
      },
    });
    assert.equal(result.code, 0, `pdfinfo could not read the ${mode} PDF.`);
    assert.ok(
      pdf.subarray(-1024).toString("latin1").trimEnd().endsWith("%%EOF"),
      `Missing end marker in the ${mode} PDF.`,
    );
    const pages = Number(/^Pages:[ \t]+(\d+)$/mu.exec(output)?.[1]);
    assert.equal(
      pages,
      evidence.pages,
      `Unexpected page count in ${mode} PDF.`,
    );
  }
}

async function readArtifact(path: string, limit = 32 * 1024 * 1024) {
  assert.equal(
    await realpath(path),
    path,
    `Symbolic link in journey artifact: ${path}`,
  );
  const file = await lstat(path);
  assert.ok(
    file.isFile() && file.nlink === 1 && file.size <= limit,
    `Invalid journey artifact: ${path}`,
  );
  return readFile(path);
}
