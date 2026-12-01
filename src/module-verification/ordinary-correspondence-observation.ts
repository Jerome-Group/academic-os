import { isRecord } from "../conformance/value-shape.js";
import type { Observation } from "../controls/generated/module-verification-1.js";
import {
  type Binding,
  binding,
  bytes,
  malformed,
  parseVerification,
  readJson,
  requireBinding,
  valueBinding,
} from "./packets.js";

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function requireOrdinaryCorrespondenceObservation(input: {
  contextId: string;
  prompt: Uint8Array;
  rawTransport: Uint8Array;
  request: Binding;
  runClaim: Binding;
  runProof: Binding;
  source: Binding;
  artifact: Binding;
  inspection: Binding;
  derivation: unknown;
}): void {
  const promptText = decoder.decode(input.prompt);
  const firstLine = promptText.indexOf("\n");
  if (firstLine <= 0)
    malformed("Missing ordinary correspondence prompt evidence.");
  const prompt = readJson(Buffer.from(promptText.slice(firstLine + 1)));
  if (
    !isRecord(prompt) ||
    !isRecord(prompt.exactBinds) ||
    !isRecord(prompt.exactRetainedRequest) ||
    !Array.isArray(prompt.exactRetainedRequest.observations) ||
    typeof prompt.formalSource !== "string" ||
    typeof prompt.inspectionTranscript !== "string"
  )
    malformed("Invalid ordinary correspondence prompt evidence.");
  requireBinding(
    "ordinary correspondence prompt request",
    input.request,
    valueBinding(prompt.exactRetainedRequest),
  );
  const promptBindings = [
    ["retainedRequest", input.request],
    ["runClaim", input.runClaim],
    ["runProof", input.runProof],
    ["artifact", input.artifact],
  ] as const;
  for (const [field, expected] of promptBindings)
    requireBinding(
      "ordinary correspondence prompt " + field,
      valueBinding(expected),
      valueBinding(prompt.exactBinds[field]),
    );
  requireBinding(
    "ordinary correspondence prompt source",
    input.source,
    binding(Buffer.from(prompt.formalSource)),
  );
  requireBinding(
    "ordinary correspondence prompt inspection",
    input.inspection,
    binding(Buffer.from(prompt.inspectionTranscript)),
  );

  const readable = prompt.exactRetainedRequest.observations.map((item) => {
    const { reference, role, file } = parseVerification<Observation>(
      item,
      "Observation",
    );
    const raw = bytes(file.content);
    return {
      reference,
      role,
      path: file.path,
      byteBinding: binding(raw),
      text: decoder.decode(raw),
    };
  });
  requireBinding(
    "ordinary correspondence readable source",
    valueBinding(readable),
    valueBinding(prompt.readableTranscription),
  );

  const prefix = "AOS_INSPECTION:";
  const inspection = prompt.inspectionTranscript
    .split(/\r?\n/u)
    .find((line) => line.startsWith(prefix));
  if (!inspection)
    malformed("The ordinary correspondence prompt lacks the observed theorem.");
  requireBinding(
    "ordinary correspondence observed theorem",
    valueBinding(readJson(Buffer.from(inspection.slice(prefix.length)))),
    valueBinding(prompt.observedTheorem),
  );

  const lines = decoder
    .decode(input.rawTransport)
    .replace(/\r?\n$/u, "")
    .split(/\r?\n/u);
  const messages: string[] = [];
  for (const [index, line] of lines.entries()) {
    const event = readJson(Buffer.from(line));
    if (!isRecord(event))
      malformed("Invalid ordinary correspondence transport.");
    if (index === 0) {
      if (
        event.type !== "thread.started" ||
        event.thread_id !== input.contextId
      )
        malformed(
          "The ordinary correspondence transport identifies another context.",
        );
    } else if (index === 1) {
      if (event.type !== "turn.started")
        malformed(
          "The ordinary correspondence transport has no observed turn.",
        );
    } else if (index === lines.length - 1) {
      if (event.type !== "turn.completed")
        malformed("The ordinary correspondence transport did not complete.");
    } else {
      if (
        !["item.started", "item.updated", "item.completed"].includes(
          String(event.type),
        ) ||
        !isRecord(event.item) ||
        (event.item.type !== "reasoning" && event.item.type !== "agent_message")
      )
        malformed(
          "The ordinary correspondence transport contains an unexpected action.",
        );
      if (
        event.type === "item.completed" &&
        event.item.type === "agent_message"
      ) {
        if (typeof event.item.text !== "string")
          malformed(
            "The ordinary correspondence transport has no response text.",
          );
        messages.push(event.item.text);
      }
    }
  }
  const [message] = messages;
  if (messages.length !== 1 || !message)
    malformed(
      "The ordinary correspondence transport has no unique final response.",
    );
  const outcome = readJson(Buffer.from(message));
  requireBinding(
    "ordinary correspondence observed final response",
    valueBinding(input.derivation),
    valueBinding(outcome),
  );
}
