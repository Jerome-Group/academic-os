import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  ConfigurationError,
  parseConfig,
  validateConfig,
} from "../../src/config/index.js";

const base = { driveMount: "/synthetic/Drive", stateRoot: "/synthetic/State" };
const local = {
  ...base,
  semester: "Y2S1",
  module: "MH2100",
  semesterRoots: { Y2S1: "Modules/Y2S1" },
};
const academic = {
  ...base,
  activeSemester: "Y2S1",
  semesters: {
    Y2S1: { root: "Modules/Y2S1", status: "active", modules: ["MH2100"] },
  },
};
const bytes = (value: unknown) => Buffer.from(JSON.stringify(value));
function refused(value: unknown, code = "invalid-config-value") {
  assert.throws(
    () => validateConfig(value),
    (error: unknown) =>
      error instanceof ConfigurationError &&
      error.code === "invalid-config" &&
      error.diagnostics.some((item) => item.code === code),
  );
}

describe("schema-derived configuration boundary", () => {
  it("keeps committed runtime schemas and generated declarations derived from the source schema", () => {
    execFileSync(
      process.execPath,
      ["scripts/generate-config-types.mjs", "--check"],
      { cwd: process.cwd(), stdio: "pipe" },
    );
  });
  it("preserves supported local, cohort and service objects, order and optional defaults", async () => {
    const example = await readFile(
      new URL("../../../academic-os.config.example.json", import.meta.url),
    );
    const parsed = parseConfig(example);
    assert.deepEqual(parsed, JSON.parse(example.toString("utf8")));
    assert.ok("semesters" in parsed);
    assert.deepEqual(Object.keys(parsed.semesters), ["Y1S2", "Y2S1", "Y2S2"]);
    for (const config of [base, local, academic]) {
      assert.deepEqual(parseConfig(bytes(config)), config);
      assert.deepEqual(parseConfig(bytes({ ...config, schemaVersion: 1 })), {
        ...config,
        schemaVersion: 1,
      });
    }
  });

  it("rejects partial local/cohort declarations instead of interpreting them as service config", () => {
    const fields = [
      ["semester", local.semester],
      ["module", local.module],
      ["semesterRoots", local.semesterRoots],
      ["activeSemester", academic.activeSemester],
      ["semesters", academic.semesters],
    ] as const;
    for (let mask = 0; mask < 1 << fields.length; mask++) {
      const config = {
        ...base,
        ...Object.fromEntries(fields.filter((_, i) => mask & (1 << i))),
      };
      if (mask === 0 || mask === 0b00111 || mask === 0b11000)
        assert.deepEqual(validateConfig(config), config);
      else
        refused(
          config,
          mask & 0b00111 && mask & 0b11000
            ? "conflicting-config-shapes"
            : "invalid-config-value",
        );
    }
    for (const schemaVersion of [0, 2, "1", null, {}, 1.5])
      refused({ ...local, schemaVersion }, "unsupported-config-version");
  });

  it("supports independent cohort NTULearn input paths", () => {
    const ntulearn = {
      coursesPath: "/synthetic/import sources/Courses.json",
      schedulePath: "/synthetic/import sources/Schedule.json",
      libraryRoot: "/synthetic/Library",
      bindings: { one: { module: "Y2S1/MH2100", role: "lecture" } },
    };
    const configured = { ...academic, ntulearn };
    assert.deepEqual(parseConfig(bytes(configured)), configured);
    assert.deepEqual(parseConfig(bytes(academic)), academic);

    for (const invalid of [
      {},
      { schedulePath: ntulearn.schedulePath },
      { coursesPath: ntulearn.coursesPath },
      { ...ntulearn, unknown: true },
      null,
      [ntulearn],
    ]) {
      assert.throws(
        () => parseConfig(bytes({ ...academic, ntulearn: invalid })),
        ConfigurationError,
      );
    }
    for (const field of ["coursesPath", "schedulePath"] as const) {
      for (const value of ["", "relative.json", "/invalid\0name.json", 42]) {
        assert.throws(
          () =>
            parseConfig(
              bytes({ ...academic, ntulearn: { ...ntulearn, [field]: value } }),
            ),
          ConfigurationError,
        );
      }
    }
    for (const config of [base, local]) {
      assert.throws(
        () => parseConfig(bytes({ ...config, ntulearn })),
        ConfigurationError,
      );
    }
  });

  it("rejects retired repair settings in every supported config shape", () => {
    for (const config of [base, local, academic]) {
      refused({ ...config, routine: { codexPath: "/codex", ghPath: "/gh" } });
    }
    refused({
      ...academic,
      repair: {
        driveRecoveryRootId: "synthetic-id",
        snapshotRoot: "/synthetic/recovery",
      },
    });
  });

  it("validates every nested owner and rejects unknown fields without reflecting supplied data", () => {
    const secret = "synthetic-credential-value-keep-private";
    const cases = [
      {
        ...base,
        calendar: {
          managementHorizon: "not-an-instant",
          credentials: { scheduledRead: "/read", interactiveWrite: "/write" },
        },
      },
      {
        ...base,
        calendar: {
          managementHorizon: "2026-01-01",
          credentials: { scheduledRead: secret, interactiveWrite: "/write" },
        },
      },
      {
        ...base,
        tasks: {
          credentials: {
            scheduledRead: "/read",
            interactiveWrite: "/write",
            [secret]: secret,
          },
        },
      },
      { ...base, textbooks: { shelfRoot: 3 } },
      {
        ...academic,
        semesters: {
          privateKey: { root: "Modules", status: "wrong", modules: [] },
        },
      },
      {
        ...academic,
        research: {
          root: "Research",
          projects: { privateKey: { folder: "Project", status: "active" } },
        },
      },
      { ...academic, seedTarget: { semester: "Y2S1", module: "wrong" } },
      { ...academic, driveApi: { moduleFolderIds: { Y2S1: { MH2100: [] } } } },
      {
        ...base,
        tasks: {
          credentials: { scheduledRead: "/read", interactiveWrite: "/write" },
          planning: { [secret]: secret },
        },
      },
    ];
    for (const config of cases) {
      assert.throws(
        () => parseConfig(bytes(config)),
        (error: unknown) => {
          assert.ok(error instanceof ConfigurationError);
          assert.ok(error.diagnostics.length);
          assert.equal(JSON.stringify(error).includes(secret), false);
          assert.equal(error.message.includes(secret), false);
          assert.equal(
            JSON.stringify(error.diagnostics).includes("privateKey"),
            false,
          );
          return true;
        },
      );
    }
  });

  it("accepts supported service settings and refuses retired planning configuration", () => {
    const value = {
      ...base,
      calendar: {
        managementHorizon: "2026-08-01T08:00:00+08:00",
        credentials: { scheduledRead: "/read", interactiveWrite: "/write" },
      },
      tasks: {
        credentials: {
          scheduledRead: "/tasks-read",
          interactiveWrite: "/tasks-write",
        },
      },
    };
    assert.deepEqual(parseConfig(bytes(value)), value);
    refused({
      ...value,
      tasks: {
        ...value.tasks,
        planning: {},
      },
    });
  });

  it("requires an explicit offset and a real calendar date for the Calendar horizon", () => {
    const credentials = { scheduledRead: "/read", interactiveWrite: "/write" };
    const configWithHorizon = (managementHorizon: string) => ({
      ...base,
      calendar: { credentials, managementHorizon },
    });
    for (const valid of [
      "2028-02-29T00:00:00.125Z",
      "2026-08-01T08:00:00+08:00",
      "2026-07-31T19:00-0500",
    ]) {
      const expected = configWithHorizon(valid);
      assert.deepEqual(parseConfig(bytes(expected)), expected);
    }
    for (const invalid of [
      "2026",
      "2026-01-01",
      "2026-01-01T08:00:00",
      "2026-02-29T08:00:00+08:00",
      "2026-04-31T08:00:00Z",
      "2026-01-01T24:30:00Z",
      "2026-01-01T08:00:00+24:00",
      "2026-01-01T08:00:00-05:60",
      "2026-01-01T08:00:00Z\n",
    ]) {
      assert.throws(
        () => parseConfig(bytes(configWithHorizon(invalid))),
        (error: unknown) =>
          error instanceof ConfigurationError &&
          error.diagnostics.some(
            ({ pointer }) => pointer === "/calendar/managementHorizon",
          ),
      );
    }
  });

  it("refuses malformed, duplicate, unsafe numeric and non-scalar UTF-8 JSON bytes with no payload in diagnostics", () => {
    const sentinel = "synthetic-sensitive-value";
    const redacted = (error: unknown) => {
      assert.ok(error instanceof ConfigurationError);
      assert.ok(error.diagnostics.length > 0);
      assert.equal(error.message.includes(sentinel), false);
      assert.equal(JSON.stringify(error.diagnostics).includes(sentinel), false);
      return true;
    };
    for (const source of [
      `{"${sentinel}":`,
      "[]",
      `{"${sentinel}":"/a","${sentinel}":"/b"}`,
      '{"a":1,"\\u0061":2}',
      '{"secret":"\\ud800"}',
      '{"schemaVersion":9007199254740993}',
      '{"schemaVersion":1e400}',
      '{"schemaVersion":-0}',
      "\ufeff{}",
    ]) {
      assert.throws(() => parseConfig(Buffer.from(source)), redacted);
    }
    assert.throws(
      () =>
        parseConfig(
          Buffer.concat([
            Buffer.from(`{"x":"${sentinel}`),
            Buffer.from([0xff, 34, 125]),
          ]),
        ),
      redacted,
    );
  });
});
