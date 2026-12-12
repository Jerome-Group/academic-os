import {
  MAINTENANCE_DOMAINS,
  MAINTENANCE_STATUSES,
} from "./maintenance-domains.js";

// The parser must enforce nonblank text even when the structured output provider ignores minLength.
const text = { type: "string", minLength: 1 } as const;

// Strict output requires every key. Null encodes an absent optional value.
const optionalText = { type: ["string", "null"], minLength: 1 } as const;

const entries = (
  properties: Record<string, unknown>,
  required: readonly string[],
) => ({
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required,
    properties,
  },
});

export const MODULE_PASS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "maintenance",
    "curated",
    "rederived",
    "superseded",
    "withdrawn",
    "parked",
    "docWrites",
    "failures",
    "noted",
  ],
  properties: {
    maintenance: entries(
      {
        domain: {
          type: "string",
          enum: MAINTENANCE_DOMAINS.map(({ id }) => id),
        },
        status: { type: "string", enum: MAINTENANCE_STATUSES },
        evidence: { type: "array", items: text, minItems: 1 },
      },
      ["domain", "status", "evidence"],
    ),
    curated: entries({ item: text, destination: text }, [
      "item",
      "destination",
    ]),
    rederived: entries(
      { item: text, derived: { type: "array", items: text, minItems: 1 } },
      ["item", "derived"],
    ),
    // Only a superseded curated decision can name a destination.
    superseded: entries({ item: text, destination: optionalText }, [
      "item",
      "destination",
    ]),
    withdrawn: entries({ item: text, evidence: text }, ["item", "evidence"]),
    parked: entries({ item: text, reason: text, evidence: text }, [
      "item",
      "reason",
      "evidence",
    ]),
    docWrites: entries({ file: text, summary: text }, ["file", "summary"]),
    failures: entries({ code: text, message: text }, ["code", "message"]),
    noted: entries({ item: text, note: text }, ["item", "note"]),
  },
} as const;
