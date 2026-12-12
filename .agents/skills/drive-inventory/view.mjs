export const title = "Drive folder inventory";

export function state({ phase, cursorSeen, retried, response }) {
  if (phase === "complete") return "Complete folder listing";
  if (phase === "partial") return "Partial listing with diagnostics";
  if (phase === "received") {
    if (response === "cursor")
      return cursorSeen ? "Repeated cursor" : "Fresh cursor";
    if (response === "rate-limited")
      return retried
        ? "Retry exhausted"
        : cursorSeen
          ? "Next page throttled"
          : "First page throttled";
    return {
      final: "Final page",
      "bad-token": "Invalid cursor",
      incomplete: "Incomplete search",
    }[response];
  }
  const page = cursorSeen ? "next page" : "first page";
  return (retried ? "Retry " : "Request ") + page;
}
export function step(action, _from, to) {
  if (action === "Read") return "observe response";
  if (action === "Advance") return "retain page and follow cursor";
  if (action === "Retry") return "wait and retry";
  return to.phase === "complete" ? "finish listing" : "retain diagnostic";
}
