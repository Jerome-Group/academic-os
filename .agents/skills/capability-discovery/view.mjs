export const title = "Agent action discovery";

export function state({ phase, query, rows }) {
  if (phase === "Starting") return "Awaiting a discovery request";
  if (phase === "Refused") return "Unknown ID refused";
  if (phase === "Indexed") {
    if (query === "full catalog") return "Full index returned";
    return rows.length === 1
      ? "Exact action returned"
      : "Prefix leaked other actions";
  }
  if (query === "full catalog") return "Full index requested";
  if (query.includes(" ") || query.includes("_"))
    return "Exact action requested";
  return "Incomplete or unknown ID requested";
}

export function step(action) {
  if (action === "ReadRequest") return "ask for the index";
  if (action === "ResolveLookup") return "resolve action ID";
  return "discovery complete";
}
