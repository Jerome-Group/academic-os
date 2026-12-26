import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { journeyReceiptLabel } from "../dist/src/capabilities/teaching-journey-evidence.js";
import { researchContractRuleEnforcement } from "../dist/src/conformance/research-rule-enforcement.js";
import { contractRuleEnforcement } from "../dist/src/conformance/rule-enforcement.js";
import {
  assertCompleteRuleEvidence,
  readResearchRuleEvidence,
  readRuleEvidence,
} from "../dist/test/support/rule-evidence.js";
import { runPassingTests } from "./check-contract-tests.mjs";
import { checkFormalBindings } from "./check-formal-bindings.mjs";

const { formalSkills, bindings } = await checkFormalBindings();
console.log(
  `${formalSkills} formal skills and ${bindings} source bindings match.`,
);

const normativeRules = uniqueMatches(
  await readFile("docs/module-folder-contract.md", "utf8"),
  /MF-[A-Z]+-[0-9]{3}/gu,
);
const normativeResearchRules = uniqueMatches(
  await readFile("docs/research-project-folder-contract.md", "utf8"),
  /RP-[A-Z]+(?:-[A-Z]+)*-[0-9]{3}/gu,
);

assertSameRules(
  "enforcement registry",
  Object.keys(contractRuleEnforcement).sort(),
  normativeRules,
);
const compiledTests = await testFiles("dist/test");
const allTests = process.argv.includes("--all-tests");
const selectedTests = allTests
  ? compiledTests
  : await ruleEvidenceTests(compiledTests);
if (selectedTests.length === 0)
  throw new Error("No compiled contract rule evidence tests found.");
console.log(
  `Running ${selectedTests.length} compiled test files for rule coverage.`,
);
const testOutput = await runPassingTests(selectedTests, {
  recorderOnly: !allTests,
});
const teachingEvidence = testOutput
  .split("\n")
  .find((line) => line.startsWith(journeyReceiptLabel));
if (teachingEvidence !== undefined) console.log(teachingEvidence);
assertCompleteRuleEvidence(readRuleEvidence(testOutput), normativeRules);
assertSameRules(
  "research enforcement registry",
  Object.keys(researchContractRuleEnforcement).sort(),
  normativeResearchRules,
);
const deterministicResearchRules = Object.entries(
  researchContractRuleEnforcement,
)
  .filter(([, enforcement]) => enforcement === "deterministic")
  .map(([ruleId]) => ruleId)
  .sort();
assertCompleteRuleEvidence(
  readResearchRuleEvidence(testOutput),
  deterministicResearchRules,
);

console.log(
  `${normativeRules.length} normative rules have machine-recorded output from passing behavioural assertions.`,
);
console.log(
  `${deterministicResearchRules.length} deterministic research rules have machine-recorded output from passing behavioural assertions; judgment rules remain human-reviewed.`,
);

async function testFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await testFiles(path)));
    else if (path.endsWith(".test.js")) files.push(path);
  }
  return files.sort();
}

async function ruleEvidenceTests(files) {
  const recorder = resolve("dist/test/support/rule-evidence.js");
  const selected = [];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    const imports = source.matchAll(
      /\b(?:from\s+|import(?:\s+|\s*\(\s*))(["'])(\.[^"']+)\1/gu,
    );
    if (
      [...imports].some(
        ([, , specifier]) => resolve(dirname(file), specifier) === recorder,
      )
    )
      selected.push(file);
  }
  return selected;
}

function uniqueMatches(source, pattern) {
  return [...new Set(source.match(pattern) ?? [])].sort();
}

function assertSameRules(label, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  const missing = expected.filter((rule) => !actual.includes(rule));
  const orphaned = actual.filter((rule) => !expected.includes(rule));
  throw new Error(
    `${label} differs from the contract; missing: ${missing.join(", ") || "none"}; orphaned: ${orphaned.join(", ") || "none"}.`,
  );
}
